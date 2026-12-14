---
changelogVersion: 1
plugin: "byaiden_runway"
version: "1.2.0"
locale: "zh-CN"
---
# Changelog

## [1.2.0]

### Added

- 新增 `nano_banana_3`（Nano Banana 3），支持 `POST /v1/text_to_image` 与 OpenAI 图片接口：Runway 列出的全部 1K 到 8K `ratio`、最多 14 张参考图、`outputCount` 1 到 4（OpenAI 接口用 `n`）和 `thinkingLevel`。按尺寸档每张预扣 4、6、12 或 35 积分，并按 Runway 返回的积分结算。
- 新增 `happywan` 与 `happywan_prime`（HappyWan 与 HappyWan Prime），支持文生视频、图生视频、视频生视频和 `POST /v1/videos`：2 到 45 秒，480p / 720p / 1080p 比例与 `auto_*` 档位，`audio`，参考图、参考视频和参考音频，首/尾关键帧，以及输入视频的 `reference` / `edit` / `extend` 模式。请求按 Runway 各档单价预扣输出秒数加输入视频秒数（有输入视频时按 45 秒），并按 Runway 返回的积分结算。
