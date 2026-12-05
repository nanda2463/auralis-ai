# Auralis AI — Desktop Application Architecture

## 1. Framework Evaluation: Tauri v2 vs. Electron

| Criterion | Tauri v2 (Recommended) | Electron |
| :--- | :--- | :--- |
| **Idle RAM Footprint** | ~40–90 MB (uses OS WebView2 / WKWebView / WebKitGTK) | ~250–450 MB (bundles Chromium + Node.js) |
| **Installer Size** | ~8–15 MB | ~90–140 MB |
| **Local AI Co-existence** | Leaves maximum RAM/VRAM free for 3B–7B quantized LLMs | Competes with local models on 8 GB laptops |
| **Native Hardware Probing** | Rust crates (`sysinfo`, `wgpu` / NVML / Metal) via typed Tauri Commands | Node native addons (`systeminformation`, C++ N-API) |
| **Security Boundary** | Capability-scoped IPC, no public port exposure, CSP enforced | Requires strict `contextIsolation` + preload hardening |
| **Platforms** | Windows (WebView2), macOS (WKWebView), Linux (WebKitGTK) | Windows, macOS, Linux |
| **Auto-Updates** | Built-in signed `tauri-plugin-updater` | `electron-updater` |

**Decision:** **Tauri v2** is selected as the target desktop shell so the existing React/Vite web frontend (`frontend/dist`) runs unmodified inside a lightweight native container while Rust commands handle hardware detection and loopback-only local AI runtime orchestration.

## 2. Security & Local Runtime Guarantees
- Local runtimes (`ollama`, `lmstudio`, or Auralis-managed runtime) bind **strictly to `127.0.0.1`** (`OLLAMA_HOST=127.0.0.1:11434`) and are never exposed to `0.0.0.0` or the public internet.
- Model downloads are restricted to the verified `LOCAL_MODEL_CATALOG` and validated via digest + test inference before marking `ready`.
- No untrusted shell scripts are executed; runtime binaries are verified via official signed installers/checksums.
