# ============================================================
# publish-github.ps1 —— 把这个 APK 发布成 GitHub 仓库的 Release
#
# 用法（token 从命令行传，不要写进文件）：
#   .\publish-github.ps1 -Token ghp_xxx -Repo medpet-apk -Tag v1.7
#
# 做的事：
#   1. 用 /user 接口确认 token 身份
#   2. 仓库不存在就建一个私有仓库
#   3. 建 Release（tag v1.7，标题带版本号）
#   4. 把 APK 作为 Release 附件上传（uploads.github.com，二进制流）
#   5. 打印 Release 页面地址与附件直链
# 重复执行安全：仓库已存在会跳过创建，同名 Release 会复用并替换同名附件。
# ============================================================

param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$Repo = 'medpet-apk',
  [string]$Tag = 'v1.7',
  [string]$AssetPath = 'C:\Users\42267\Doubao\chats\2026-12-03\new-chat-1\小医小医-全装备贴图版-debug.apk',
  [string]$AssetName = 'medpet-1.7-debug.apk',
  [string]$ReleaseName = '小医小医 v1.7 · 全装备真实贴图版',
  [string]$Notes = "23 件装备全部改成真实图片贴图（去背归一化 1120x1140），废弃代码绘制的 SVG 挂件。`n`n- 新增防护三件：全套防护服 / N95+护目镜 / 医用口罩`n- 有贴图时隐藏底图，修复防护服兜帽边缘漏出头发`n- 版本 1.7.0（versionCode 8），debug 签名，可直接安装"
)

$ErrorActionPreference = 'Stop'
$api = 'https://api.github.com'
$headers = @{
  Authorization          = "Bearer $Token"
  Accept                 = 'application/vnd.github+json'
  'X-GitHub-Api-Version' = '2022-11-28'
  'User-Agent'           = 'medpet-publisher'
}

if (-not (Test-Path -LiteralPath $AssetPath)) { throw "找不到 APK：$AssetPath" }
$asset = Get-Item -LiteralPath $AssetPath
Write-Host ("APK: {0}  {1:N2} MB" -f $asset.Name, ($asset.Length / 1MB))

# ---------- 1. 身份 ----------
$me = Invoke-RestMethod -Uri "$api/user" -Headers $headers -Method Get
$owner = $me.login
Write-Host "已登录：$owner"

# ---------- 2. 仓库 ----------
$repoFull = "$owner/$Repo"
$exists = $true
try {
  Invoke-RestMethod -Uri "$api/repos/$repoFull" -Headers $headers -Method Get | Out-Null
} catch {
  if ($_.Exception.Response.StatusCode.value__ -eq 404) { $exists = $false } else { throw }
}

if ($exists) {
  Write-Host "仓库已存在，直接复用：$repoFull"
} else {
  $body = @{
    name        = $Repo
    private     = $true
    description = '小医小医 · 医学生刷题 + 宠物养成 App 的安装包存放处'
    has_issues  = $false
    has_wiki    = $false
  } | ConvertTo-Json
  Invoke-RestMethod -Uri "$api/user/repos" -Headers $headers -Method Post -Body $body -ContentType 'application/json' | Out-Null
  Write-Host "已创建私有仓库：$repoFull"
}

# ---------- 3. Release ----------
$relBody = @{
  tag_name         = $Tag
  name             = $ReleaseName
  body             = $Notes
  draft            = $false
  prerelease       = $false
} | ConvertTo-Json

$release = $null
try {
  $release = Invoke-RestMethod -Uri "$api/repos/$repoFull/releases/tags/$Tag" -Headers $headers -Method Get
  Write-Host "Release $Tag 已存在，复用并替换附件"
  Invoke-RestMethod -Uri "$api/repos/$repoFull/releases/$($release.id)" -Headers $headers -Method Patch -Body $relBody -ContentType 'application/json' | Out-Null
} catch {
  if ($_.Exception.Response.StatusCode.value__ -eq 404) {
    $release = Invoke-RestMethod -Uri "$api/repos/$repoFull/releases" -Headers $headers -Method Post -Body $relBody -ContentType 'application/json'
    Write-Host "已创建 Release $Tag"
  } else { throw }
}

# 已有同名附件先删掉，避免重复
$assets = Invoke-RestMethod -Uri "$api/repos/$repoFull/releases/$($release.id)/assets" -Headers $headers -Method Get
foreach ($a in $assets) {
  if ($a.name -eq $AssetName) {
    Invoke-RestMethod -Uri "$api/repos/$repoFull/releases/assets/$($a.id)" -Headers $headers -Method Delete | Out-Null
    Write-Host "删除旧附件：$AssetName"
  }
}

# ---------- 4. 上传附件 ----------
$uploadHeaders = $headers.Clone()
$uploadHeaders['Content-Type'] = 'application/vnd.android.package-archive'
$bytes = [System.IO.File]::ReadAllBytes($asset.FullName)
$assetUrl = "https://uploads.github.com/repos/$repoFull/releases/$($release.id)/assets?name=$([uri]::EscapeDataString($AssetName))"

Write-Host ("上传中…… {0:N2} MB" -f ($bytes.Length / 1MB))
$uploaded = Invoke-RestMethod -Uri $assetUrl -Headers $uploadHeaders -Method Post -Body $bytes -TimeoutSec 600
Write-Host ("上传完成：{0}  {1:N2} MB" -f $uploaded.name, ($uploaded.size / 1MB))

# ---------- 5. 结果 ----------
Write-Host ''
Write-Host "Release 页面：https://github.com/$repoFull/releases/tag/$Tag"
Write-Host "附件直链（私有仓库需登录）：$($uploaded.browser_download_url)"