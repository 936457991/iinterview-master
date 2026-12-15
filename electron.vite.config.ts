import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
      {
        name: 'coderpad-scroll',
        writeBundle(options) {
          if (process.platform === 'win32') {
            this.addWatchFile(resolve('src/main/native/coderpad-wheel_windows.go'))
            execFileSync(process.execPath, [resolve('scripts/build-windows-wheel.cjs')], {
              stdio: 'inherit'
            })
            return
          }
          if (process.platform !== 'darwin') return
          const source = resolve('src/main/native/coderpad-scroll.mm')
          this.addWatchFile(source)
          const include = resolve(dirname(process.execPath), '../include/node')
          execFileSync(
            'xcrun',
            [
              'clang++',
              '-std=c++17',
              '-fobjc-arc',
              '-bundle',
              '-arch',
              'arm64',
              '-arch',
              'x86_64',
              '-mmacosx-version-min=11.0',
              '-undefined',
              'dynamic_lookup',
              '-framework',
              'AppKit',
              '-framework',
              'ApplicationServices',
              '-I',
              include,
              source,
              '-o',
              resolve(options.dir!, 'coderpad-scroll.node')
            ],
            { stdio: 'inherit' }
          )
        }
      }
    ]
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@electron-toolkit/preload'] })]
  },
  renderer: {
    plugins: [react()]
  }
})
