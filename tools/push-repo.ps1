# ============================================================
# push-repo.ps1 —— 把本地仓库推上 GitHub（不需要打开任何界面）
#
# 用法：
#   .\push-repo.ps1 -Token ghp_xxx -Repo medpet -Private
#   .\push-repo.ps1 -Token ghp_xxx -Repo medpet -Public
#
# 做的事：
#   1. 用 token 查身份（/user），确认用户名
#   2. 远程仓库不存在就建（私有/公开由 -Private 决定）
#   3. git remote add origin（已存在则 set-url）
#   4. git push -u origin main
#   5. 打印仓库地址
#
# 重复执行安全：仓库已存在会跳过创建；remote 已存在会覆盖 URL；已推送的分支再推是快进操作。
# token 只在内存里用，不写磁盘。
# ============================================================

param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$Repo = 'medpet',
  [switch]$Private,
  [string]$Description = '小医小医 · 医学刷题 + 桌面宠物（React 18 + Vite + Capacitor），含 v1.7.0 APK',
  [string]$LocalPath = 'D:\Doubao\chats\2026-12-03\new-chat-1',
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$git = Join-Path $env:LOCALAPPDATA 'GitHubDesktop\app-3.5.8\resources\app\git\cmd\git.exe'
if (-not (Test-Path -LiteralPath $git)) {
  $git = (Get-Command git -ErrorAction SilentlyContinue).Source
}
if (-not $git) { throw '找不到 git：GitHub Desktop 自带 git 与 PATH 中的 git 都不可用' }

$api = 'https://api.github.com'
$headers = @{
  Authorization          = "Bearer $Token"
  Accept                 = 'application/vnd.github+json'
  'X-GitHub-Api-Version' = '2022-11-28'
  'User-Agent'           = 'medpet-publisher'
}

Push-Location -LiteralPath $LocalPath
try {
  # ---------- 0. 本地状态 ----------
  $branch = (& $git branch --show-current).Trim()
  if (-not $branch) { throw '当前不在任何分支上' }
  $head = (& $git rev-parse --short HEAD).Trim()
  Write-Host "[0] 本地分支 $branch，HEAD $head"

  # ---------- 1. 身份 ----------
  if ($DryRun) {
    Write-Host "[1] (dry-run) GET $api/user  -> 取 login 作为 owner"
    $owner = 'DRYRUN-OWNER'
  } else {
    $me = Invoke-RestMethod -Uri "$api/user" -Headers $headers -Method Get
    $owner = $me.login
    Write-Host "[1] 已认证：$owner"
  }

  # ---------- 2. 建仓库 ----------
  $repoUrl = "https://github.com/$owner/$Repo.git"
  $visibility = if ($Private) { 'private' } else { 'public' }
  if ($DryRun) {
    Write-Host "[2] (dry-run) POST $api/user/repos  name=$Repo private=$([bool]$Private)"
  } else {
    $exists = $true
    try {
      Invoke-RestMethod -Uri "$api/repos/$owner/$Repo" -Headers $headers -Method Get | Out-Null
    } catch {
      if ($_.Exception.Response.StatusCode.value__ -eq 404) { $exists = $false } else { throw }
    }
    if ($exists) {
      Write-Host "[2] 仓库已存在，跳过创建：https://github.com/$owner/$Repo"
    } else {
      $body = @{
        name        = $Repo
        description = $Description
        private     = [bool]$Private
        has_issues  = $true
        has_wiki    = $false
        auto_init   = $false
      } | ConvertTo-Json
      Invoke-RestMethod -Uri "$api/user/repos" -Headers $headers -Method Post `
        -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' | Out-Null
      Write-Host "[2] 已创建 $visibility 仓库：https://github.com/$owner/$Repo"
    }
  }

  # ---------- 3. remote ----------
  if ($DryRun) {
    Write-Host "[3] (dry-run) git remote set-url/add origin $repoUrl"
    Write-Host "[4] (dry-run) git push -u origin $branch"
    Write-Host "`n完成（dry-run，未做任何网络写入）"
    return
  }
  $remotes = & $git remote
  if ($remotes -contains 'origin') {
    & $git remote set-url origin $repoUrl
    Write-Host "[3] origin 已更新为 $repoUrl"
  } else {
    & $git remote add origin $repoUrl
    Write-Host "[3] origin 已添加 $repoUrl"
  }

  # ---------- 4. 推送 ----------
  if ($DryRun) {
    Write-Host "[4] (dry-run) git push -u origin $branch"
    Write-Host "`n完成（dry-run，未做任何网络写入）"
    return
  }
  $pushUrl = "https://x-access-token:$Token@github.com/$owner/$Repo.git"
  & $git push $pushUrl "refs/heads/$branch:refs/heads/$branch" 2>&1 | ForEach-Object { Write-Host "    $_" }
  # 把 origin 的 URL 换回不带 token 的形式，避免 token 落进 .git/config
  & $git remote set-url origin $repoUrl

  Write-Host "`n[4] 推送完成：https://github.com/$owner/$Repo"
  Write-Host "    APK 直链：https://github.com/$owner/$Repo/raw/$branch/releases/medpet-v1.7.0-debug.apk"
}
finally {
  Pop-Location
}