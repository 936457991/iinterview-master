# InterviewHelp

InterviewHelp 将 CoderPad 和共享文档放在同一个桌面窗口里。共享屏幕时，你可以在本机查看代码、设计图或协作提示，同时操作下方正在演示的应用。对方是否看到 InterviewHelp，取决于工具箱的共享设置和会议软件的捕获方式。

## 第一次使用

1. 登录后，在「房间管理」找到对应房间，点击「进入」。如果由你组织面试，可点击「创建房间」，填写房间名称，并按需添加 CoderPad 和系统设计链接。
2. 同时配置了两个链接时，使用房间顶部的「切换为系统设计页」和「切换为代码页」往返。需要在浏览器中查看当前页面时，点击「打开链接」。
3. 只想分享房间号时，直接点击房间顶部的号码。需要整理会议信息时，使用房间卡片上的「一键复制」，内容包括用户名、密码，以及已填写的会议号、会议链接和协作页面链接。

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
