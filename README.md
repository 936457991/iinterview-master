# InterviewHelp

InterviewHelp 将 CoderPad 和共享文档放在同一个桌面窗口里。共享屏幕时，你可以在本机查看代码、设计图或协作提示，同时操作下方正在演示的应用。对方是否看到 InterviewHelp，取决于工具箱的共享设置和会议软件的捕获方式。

## 桌面端第一次使用

1. 登录后自动打开最近更新且有可用链接的工作区。优先进入代码页，代码链接缺失或过期时进入系统设计页。链接尚未就绪时，客户端会自动重试。
2. 点击顶部「代码」或「系统设计」切换页面。未配置链接或代码链接已过期时，页面会提示联系管理员，链接更新后自动加载。有多个工作区时，可在顶部下拉框中切换。
3. 点击顶部的房间号可复制号码。点击「打开链接」可在浏览器中查看当前页面。需要更换账号时，点击「退出登录」。
4. 两个链接都可用时，手动切换后另一侧按钮显示 2 秒倒计时。倒计时期间仍可使用其他工具。
5. 房间创建者和管理员可点击顶栏的「编辑」，修改名称、描述、代码链接、到期日期或系统设计链接。没有有效链接的房间仍可由有权限的用户编辑。
6. 有未保存的修改时，点击弹窗外部、右上角关闭按钮或按 Esc 会先询问是否放弃修改。点击底部「取消」直接退出，不保存。

## 界面与前台 Web

- 首次打开使用浅色。登录后可在顶部工具箱切换语言和主题，等待分配房间时也能使用。客户端与浏览器各自记住选择，登录页和工作区共用语言设置。
- 小窗口中可滚动编辑表单，底部的「取消」和「保存」始终可见。标题栏空间不足时，红色鼠标图标代表穿透已开启，旁边显示退出快捷键。
- Web 登录后停留在「房间配置」页，可查看代码和系统设计链接的状态、代码到期时间，并切换房间。有权限的用户可点击「编辑房间」修改配置。点击「打开链接」会在新标签页或新窗口中打开目标页面，原配置页保留。登录、保存或刷新配置均不会自动打开外部页面。
- 桌面端保留窗口控制和底部悬停滚动。应用主题只影响本站界面，第三方编辑器和画布保留各自的配色。

## 共享屏幕时使用

1. **设置对方看到的内容。** 点击房间右上角的扳手。「共享屏幕时显示窗口」默认关闭，应用会请求系统从共享画面中排除本窗口；需要一起看代码时，打开这个开关。Mac 上使用 ScreenCaptureKit 的软件仍可能录到窗口。正式共享前，可用另一台设备查看接收端画面；需要录制时，可先试录一小段。[屏幕捕获兼容性说明](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows)
2. **调整自己看到的窗口。** 在工具箱调节透明度，或用下表的快捷键移动和缩放窗口。工具箱悬浮在代码区右上方，点扳手、关闭按钮或按 `Esc` 均可收起。
3. **边看提示边操作下方应用。** 按 `⌘⌥X` 开启穿透。标题栏显示红色「穿透中」时，鼠标点击会落到下方应用；指针放在 CoderPad 代码区时，可用滚轮或触控板滚动。要选中文字、编辑代码或使用工具箱，再按一次标题栏显示的快捷键。

## Mac 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 显示或隐藏本机主窗口 | `⌘B` |
| 开启或退出穿透模式 | `⌘⌥X` |
| 调淡或调实窗口，每次 10 个百分点，范围 10%–100% | `⌘[` / `⌘]` |
| 按方向移动窗口 | `⌘` + 方向键 |
| 增加或减小窗口高度 | `⌘⌥↑` / `⌘⌥↓` |
| 缩小或放大窗口宽度 | `⌘⌥←` / `⌘⌥→` |
| 切换窗口置顶 | `⌘⌥T` |
| 退出应用（应用在前台时） | `⌘Q` |

其中 `⌘` 是 Command，`⌥` 是 Option。窗口控制快捷键注册成功后，在操作其他窗口时也可使用。Windows 的对应组合使用 Ctrl 和 Alt 替换 Command 和 Option。穿透快捷键默认为 `Ctrl+Alt+X`；如果被占用，应用会尝试 `Ctrl+Alt+Shift+X`，请以标题栏提示为准。

## Mac 首次打开与滚动权限

- **首次安装。** 打开 DMG，将 InterviewHelp 拖到「应用程序」后启动。如果提示无法验证开发者，确认安装包来源可信后，在「系统设置 → 隐私与安全性」中点击「仍要打开」。如果明确提示应用已损坏，请重新获取完整安装包。[Apple 打开 App 指南](https://support.apple.com/zh-cn/102445)
- **穿透后无法滚动。** 先退出穿透，点击「工具箱 → 辅助功能设置」，为当前安装的 `InterviewHelp.app` 开启权限，再回到代码区测试。

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

Use Node.js 22.12 or newer. The Web deployment uses Node.js 22 and `npm ci`.

```bash
$ pnpm install
```

Windows development and Windows packaging (including cross-builds) require Go 1.20+ on the build machine for the CoderPad wheel helper. The installer bundles the compiled helper.

### Development

```bash
$ pnpm dev
```

### Build

```bash
# For windows
$ pnpm build:win

# For macOS
$ pnpm build:mac

# For Linux
$ pnpm build:linux
```
