# PlutonoC 后端迁移预览

官网的留言、访客统计和管理接口由 Workers 与 D1 提供。仓库内的 Wrangler 配置供本地预览使用。线上绑定独立的数据库和密钥。

- `sync-validation.py` 从正式实现同步输入校验。改过源规则后重新生成并用 `--check` 校验。
- `validate-backup.py <备份目录>` 在内存数据库验证导出结构、标识和记录数量。正式迁移时才用 `--sql` 生成私有导入文件，并保存到同一备份目录。
- 本地预览先对 `DB` 执行 D1 迁移，再启动 Worker。测试站点地址为 `http://127.0.0.1:9137`，Worker 监听 `127.0.0.1:9140`。API 测试用 `node cloudflare/preview-test.mjs`，网页复测用 `node cloudflare/preview-browser.cjs <备份目录>`。
- 预览和生产使用不同数据库和密钥。线上凭据通过 Worker Secrets 设置，只在本地预览时使用测试脚本里的密钥。
- 远程预览使用合成留言和标记的统计事件。发布前核对留言审核、管理员权限、统计口径和历史数据回填。
- `MEDIA_ENABLED=true` 时，`/media` 只提供 GitHub Release `site-media-v1` 的两支已公开视频，流式透传 Range 请求。它独立于预览数据库和管理员密钥。替换 API Worker 时需带上此路由，并复核两支视频的 206 响应、播放和进度跳转。
- 正式数据库 `plutonoc-production` 与预览隔离，位于 APAC。迁移前用最新导出验证记录，暂停旧后台的内容编辑与留言审核，切换后核对缓存旧页面产生的迟到记录。发布应用的权限仅限 `plutonoc-astronomy` 仓库的 Contents 写入。访客记录只存于私有数据库和受限备份目录。
