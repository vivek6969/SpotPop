# SPOTPOP V1 — Before & After Benchmark (`BEFORE_AFTER_BENCHMARK.md`)

**Date**: 2026-12-03  
**Environment**: Windows, Node.js v24.19.0 (`--expose-gc`), 800×600 JPEG test payloads, isolated temp DB.

| Metric | BEFORE (with TFJS + NSFWJS) | AFTER (Lightweight + Semaphore) | Improvement |
|---|---|---|---|
| **Idle RAM (RSS / Heap)** | 82.66 MB / 10.80 MB | **65.79 MB / 10.47 MB** | -20.4% RSS |
| **Startup RAM (RSS / Heap)** | 158.88 MB / 66.51 MB | **88.93 MB / 12.94 MB** | **-44.0% RSS / -80.5% Heap** |
| **Post-GC RAM (RSS / Heap)** | 237.12 MB / 51.35 MB | **168.94 MB / 9.45 MB** | **-28.8% RSS / -81.6% Heap** |
| **100 Sequential Uploads Time** | 82,325.6 ms (82.3s) | **457.3 ms (0.46s)** | **180× faster** |
| **10 Concurrent Uploads Time** | 9,974.8 ms (9.97s) | **49.0 ms** | **203× faster** |
| **25 Concurrent Uploads** | Blocked behind TFJS CPU queue | **86.2 ms** (Peak 222.77 MB RSS, 14.88 MB Heap) | Completed in <0.1s |
| **50 Concurrent Uploads** | Blocked behind TFJS CPU queue | **182.8 ms** (Peak 320.81 MB RSS, 19.97 MB Heap) | Completed in <0.2s |
| **100 Concurrent Uploads** | Timed out (>180,000 ms) | **2,172.1 ms** (Peak 381.59 MB RSS, 29.64 MB Heap) | **>82× faster, no timeout** |
| **Vite Build Modules / Time** | 3,016 modules / 1,310 ms | **1,740 modules / 634 ms** | **-42% modules, 2× faster** |
| **Test Suite (`npm test`)** | 210 tests / 9.67s | **210 / 210 passed in 7.05s** | **-27% test duration** |
