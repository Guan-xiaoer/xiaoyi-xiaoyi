import { useAppUpdate } from '../../lib/appUpdate';
import UpdateModal from './UpdateModal';

/**
 * 全局挂载点：把 appUpdate 仓库里的弹窗状态接到 UpdateModal 上。
 * 挂在 main.tsx 顶层，所以无论当前在哪个页面（含 APK 启动首屏）
 * 都能弹出更新提示。
 */
export default function AppUpdateGate() {
  const { modalOpen, info, currentVersion, dismiss, openDownload } = useAppUpdate();

  return (
    <UpdateModal
      open={modalOpen}
      currentVersion={currentVersion}
      info={info}
      onLater={dismiss}
      onUpdate={() => {
        if (info) openDownload(info.updateUrl);
        dismiss();
      }}
    />
  );
}