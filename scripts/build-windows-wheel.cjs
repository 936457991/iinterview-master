const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const { resolve } = require('node:path')

function buildWheel(arch) {
  const goArch = { x64: 'amd64', arm64: 'arm64' }[arch]
  if (!goArch) throw new Error('CoderPad wheel routing requires 64-bit Windows')
  const dir = resolve(__dirname, '../out/win-wheel', arch)
  mkdirSync(dir, { recursive: true })
  execFileSync(
    'go',
    [
      'build',
      '-trimpath',
      '-ldflags=-s -w -buildid=',
      '-o',
      resolve(dir, 'coderpad-wheel.exe'),
      resolve(__dirname, '../src/main/native/coderpad-wheel_windows.go')
    ],
    {
      env: { ...process.env, GOOS: 'windows', GOARCH: goArch, CGO_ENABLED: '0' },
      stdio: 'inherit'
    }
  )
}

// electron-builder also calls this hook when cross-packaging from macOS.
module.exports = async (context) => {
  if (context.electronPlatformName === 'win32')
    buildWheel(require('electron-builder').Arch[context.arch])
}
if (require.main === module) buildWheel(process.arch)
