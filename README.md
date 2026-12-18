---
translations:
  zh-CN: README.zh-CN.md
---
# Runway

**English** | [简体中文](README.zh-CN.md)

Generates videos with Runway's Gen-4.5 and Gen-4 Turbo, edits videos with Aleph 2.0, transfers a performance onto a character with Act-Two, and generates images with Gen-4 Image and Gen-4 Image Turbo, through the [Runway API](https://docs.dev.runwayml.com/). It also serves models Runway resells: Alibaba's HappyWan and HappyWan Prime video, and Google's Nano Banana 3 images.

Besides Runway's own models, the plugin serves `happywan`, `happywan_prime` and `nano_banana_3` from Runway's catalog. Runway's API resells many more labs' models (Seedance, Kling, Veo, GPT Image and more), each with its own request fields and price rules; those are not offered here. The retired `gen3a_turbo` and `gen4_aleph` no longer work on Runway; use `gen4.5` or `gen4_turbo`, and `aleph2`.

## Channel setup

- Install the plugin, then add a channel of the Task Plugin type and bind it to `byaiden_runway`.
- The key is a Runway API secret from the [Runway Developer Portal](https://dev.runway.com/). Paste it as the channel key; the plugin sends it as `Authorization: Bearer` together with the required `X-Runway-Version: 2024-11-06` header.
- Leave the API address empty to use `https://api.dev.runwayml.com`. Enter another address only when you reach Runway through a proxy, and leave `/v1` off the end.
- Add the models you offer to the channel: `gen4.5`, `gen4_turbo`, `aleph2`, `act_two`, `gen4_image`, `gen4_image_turbo`, `nano_banana_3`, `nano_banana_3_layers`, `nano_banana_3_upscale`, `happywan`, `happywan_prime`. A channel can also offer them under other names through model mapping.

## Models and endpoints

| Endpoint | What it does | Models |
| --- | --- | --- |
| `POST /v1/text_to_video` | Runway's text to video body; HappyWan also takes `audio`, image `references`, `referenceVideos` and `referenceAudio` | `gen4.5`, `happywan`, `happywan_prime` |
| `POST /v1/image_to_video` | Runway's image to video body, `promptImage` is the first frame; on HappyWan it may also be a list of first/last keyframes or of reference images | `gen4.5`, `gen4_turbo`, `happywan`, `happywan_prime` |
| `POST /v1/video_to_video` | Runway's Aleph 2.0 video edit: `videoUri`, `promptText`, timed `keyframes`, `targetAspectRatio` | `aleph2` |
| `POST /v1/video_to_video` | HappyWan with an input video: `promptVideo`, `promptText`, `mode` (`reference`, `edit` or `extend`), plus the references above | `happywan`, `happywan_prime` |
| `POST /v1/character_performance` | Act-Two: a `character` image or video performs the `reference` video | `act_two` |
| `POST /v1/text_to_image` | Runway's text to image body with up to three `referenceImages` | `gen4_image`, `gen4_image_turbo` |
| `POST /v1/text_to_image` | `referenceImages`, `promptText` | `nano_banana_3_layers` |
| `POST /v1/image_upscale` | `imageUri`, `resolution` | `nano_banana_3_upscale` |
| `POST /v1/text_to_image` | Nano Banana 3: `promptText`, `ratio` (1K to 8K sizes), up to 14 `referenceImages` to edit or combine, `outputCount` (1 to 4), `thinkingLevel` | `nano_banana_3` |
| `GET /runway/v1/tasks/{id}` | Runway's task object for a task submitted on the paths above | all |
| `POST /v1/videos` | OpenAI video API: `prompt`, `seconds`, `size`, `input_reference` (first frame), plus Runway's `ratio`, `seed`, `outputFormat`, `proresProfile` and `contentModeration` | `gen4.5`, `gen4_turbo` |
| `POST /v1/videos` | OpenAI video API on HappyWan: `prompt`, `seconds`, `size`, `input_reference` (first frame), plus Runway's `ratio` (including `auto_480p`, `auto_720p`, `auto_1080p`) and `audio` | `happywan`, `happywan_prime` |
| `POST /v1/images/generations` | OpenAI Images API: `prompt`, `size`, plus Runway's `ratio`, `seed`, `referenceImages`; on `nano_banana_3` also `n` (1 to 4) and `thinkingLevel` instead of `seed` | `gen4_image`, `gen4_image_turbo`, `nano_banana_3` |
| `POST /v1/images/edits` | OpenAI image edits: every `image` becomes a reference image | `gen4_image`, `gen4_image_turbo`, `nano_banana_3` |

Runway's own paths are also served under the plugin's prefix, for example `/byaiden_runway/v1/text_to_video`. The gateway reserves `/v1/tasks`, so the task query lives at `/runway/v1/tasks/{id}` (and `/byaiden_runway/runway/v1/tasks/{id}`) instead of Runway's `/v1/tasks/{id}`; the Runway SDKs' built-in polling therefore does not work against the gateway. The reply keeps Runway's task object with the gateway task id; when the task has succeeded, each `output` URL is the gateway's download address, which keeps working after Runway's own link expires. Task status retains `cost.credits` for two-layer settlement.

For a task from `POST /v1/videos`, clients poll `GET /v1/videos/{task_id}` and download the file from `GET /v1/videos/{task_id}/content`. The OpenAI Images endpoints wait for the image and answer with its URL, or with base64 data when the request sets `response_format: "b64_json"`; the gateway waits up to `TASK_PLUGIN_PROTOCOL_TIMEOUT_SECONDS` (600 seconds by default).

Media inputs are HTTPS URLs or data URIs (up to 5 MB, as Runway accepts them). To use an earlier result, such as editing a Gen-4.5 video with Aleph 2.0, pass `{"task_id": "task_..."}` (optionally with `output_index`) where a URL goes, for example `"videoUri": {"task_id": "task_..."}`. The gateway checks that the task belongs to the caller, and the plugin sends a fresh Runway URL of that output.

## 4K video, layers and upscaling

- Use `happywan_prime` on all three video routes or `/v1/videos` with `ratio` set to `4410:1890`, `3840:2160`, `3336:2502`, `2880:2880`, `2502:3336`, `2160:3840`, `4096:2160` or `auto_4k`. Edit and extend require auto framing. Keyframes exclude `3840:2160` and `4096:2160`. Use unpositioned references for those sizes. `dynamicRange` defaults to `sdr`. Only 4K allows `hdr`. Output costs 51 credits/s for SDR or 59 for HDR plus 31 credits/s for input video. The largest reservation is 4050 credits for 45 seconds each of input and HDR output.
- Both image tools below use native Runway tasks with the existing polling and download flow. Upgrade both gateways, then add and price the models on each.
- `POST /v1/text_to_image` with `{"model":"nano_banana_3_layers","referenceImages":[{"uri":"https://example.com/a.png"}]}` splits one image for 24 credits total. `promptText` is optional. The `layers` result preserves positions and stacking order when available.
- `POST /v1/image_upscale` with `{"model":"nano_banana_3_upscale","imageUri":"https://example.com/a.png","resolution":"4k"}` enlarges a smaller image. `2k` (default), `4k` and `8k` cost 6, 12 and 35 credits respectively.

## Billing

The price table has one field, "Runway credit unit price". Each task is charged by the Runway credits it costs; one credit is USD 0.01 at Runway's list price. Quota is USD x 500000.

- When the task is submitted, the gateway reserves the credits from Runway's published price table. When the task succeeds, it settles on the `cost.credits` Runway reports for the task. A missing or zero count keeps the reservation.
- Gen-4.5 is 12 credits per second and Gen-4 Turbo 5 credits per second of the requested `duration` (2 to 10 seconds). A request without `ratio` or `duration` is sent as `1280:720` and 5 seconds, so the reservation matches what Runway renders.
- Gen-4.5 `outputFormat` adds 5 credits per second for `prores` and `png_sequence`, and 20 credits per second for the 10-bit and HDR formats.
- Aleph 2.0 is 28 credits per second of the input video (56 at least), and Act-Two 5 credits per second of the reference performance. The plugin cannot measure the input video, so both reserve 30 seconds, the longest input Runway takes (840 and 150 credits; an Aleph `outputFormat` reserves its surcharge on top, up to 2040 credits for `sdr_rec709_10bit`), and settle on what Runway reports. The caller needs enough balance for the reservation.
- Gen-4 Image is 5 credits for a 720p `ratio` (`1280:720`, `720:1280`, `720:720`, `960:720`, `720:960`, `1680:720`) and 8 credits for every other ratio; a request without `ratio` is sent as `1920:1080`. Gen-4 Image Turbo is 2 credits per image.
- Nano Banana 3 (`nano_banana_3`) is 4 credits per 1K image, 6 per 2K, 12 per 4K and 35 per 8K image, times `outputCount`. The size class follows `ratio`: `1024:1024` and the other 1K ratios, `2048:2048` and the other 2K ratios, and so on up to `8192:8192`. A request without `ratio` is sent as `1024:1024` (1K). Images sent as `referenceImages` (edits) cost nothing extra.
- HappyWan (`happywan`) is 5, 10 or 20 credits per second of output at 480p, 720p or 1080p, plus the same rate per second of input video. HappyWan Prime (`happywan_prime`) is 6.8, 14 or 28 credits per second of output plus 4.08, 8.4 or 16.8 per second of input video. The tier follows `ratio` (`auto_480p`, `auto_720p`, `auto_1080p` or a size of that tier); a request without `ratio` is sent as `1280:720` on text to video and `auto_720p` otherwise, and without `duration` as 5 seconds. Input video is the `promptVideo` and any `referenceVideos`; reference images and audio are free. The plugin cannot measure input videos, so a request with one reserves 45 seconds of input (the combined limit), and an `edit`, which is as long as its input video, also reserves 45 seconds of output (up to 2016 credits on HappyWan Prime at 1080p); the task then settles on the credits Runway reports. For example, a 5-second 720p HappyWan video without input video is 50 credits, USD 0.50.
- Failed tasks are refunded in full by the gateway. Runway itself charges content-moderation failures like successful generations, so repeated moderated requests cost the channel owner credits that callers do not pay.

Recommended task expressions at Runway's list price, per model (to add a margin, multiply each unit price inside the expression, for example `0.01` becomes `0.012` at 1.2x; appending `* 1.2` to the whole expression still bills correctly but the model page can no longer show it as a price table):

| Model | Expression |
| --- | --- |
| `gen4.5` | `tier("base", u("credits") * 0.01)` |
| `gen4_turbo` | `tier("base", u("credits") * 0.01)` |
| `aleph2` | `tier("base", u("credits") * 0.01)` |
| `act_two` | `tier("base", u("credits") * 0.01)` |
| `gen4_image` | `tier("base", u("credits") * 0.01)` |
| `gen4_image_turbo` | `tier("base", u("credits") * 0.01)` |
| `nano_banana_3` | `tier("base", u("credits") * 0.01)` |
| `nano_banana_3_layers` | `tier("base", u("credits") * 0.01)` |
| `nano_banana_3_upscale` | `tier("base", u("credits") * 0.01)` |
| `happywan` | `tier("base", u("credits") * 0.01)` |
| `happywan_prime` | `tier("base", u("credits") * 0.01)` |

Because every model reports the credits Runway charges, the expression is the same for each; save a different factor per model to give models different margins. For example, a 5-second Gen-4.5 video is 60 credits, USD 0.60, quota 300000 at list price. Check the [Runway pricing page](https://docs.dev.runwayml.com/guides/pricing) when you set prices.

## Example

```bash
curl https://your-gateway.example.com/v1/image_to_video \
  -H "Authorization: Bearer $NEWAPI_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "gen4.5", "promptText": "The camera slowly pushes in as leaves drift past", "promptImage": "https://example.com/first-frame.jpg", "ratio": "1280:720", "duration": 5}'
```

Poll the task with the `id` from the reply:

```bash
curl https://your-gateway.example.com/runway/v1/tasks/{id} \
  -H "Authorization: Bearer $NEWAPI_TOKEN"
```

A video through the OpenAI video API:

```bash
curl https://your-gateway.example.com/v1/videos \
  -H "Authorization: Bearer $NEWAPI_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "gen4.5", "prompt": "A paper boat drifting on a calm pond", "seconds": 5, "size": "1280x720"}'
```

HappyWan from an input video, and Nano Banana 3 at 2K:

```bash
curl https://your-gateway.example.com/v1/video_to_video \
  -H "Authorization: Bearer $NEWAPI_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "happywan", "promptText": "Turn the street into a snowy night", "promptVideo": "https://example.com/street.mp4", "mode": "edit", "ratio": "auto_720p"}'

curl https://your-gateway.example.com/v1/text_to_image \
  -H "Authorization: Bearer $NEWAPI_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "nano_banana_3", "promptText": "A watercolor map of a harbor town", "ratio": "2496:1664"}'
```

## Through another New API gateway

Use this when your public gateway forwards Runway requests to a second New API gateway that holds the Runway key.

- Install this plugin, same version, on both gateways. On the second gateway set up the channel as described above.
- On the public gateway create a New API (60) channel: Base URL is the second gateway's address, the key is one of its tokens, and pick this plugin under 上游任务插件 (upstream task plugins). List the same model names.
- Set prices on the public gateway with the same expressions as above: the request reserves the same credits, and a finished task settles on the credits Runway charged, which the second gateway's task route returns as `cost.credits`. The second gateway charges its own prices to the token.
- The plugin calls the second gateway's `/{key}/v1/text_to_video`, `/{key}/v1/image_to_video`, `/{key}/v1/video_to_video`, `/{key}/v1/character_performance`, `/{key}/v1/text_to_image`, `/{key}/v1/image_upscale` and `/{key}/runway/v1/tasks/{id}`. `{"task_id"}` references to earlier tasks are passed on as the second gateway's task ids.
- Files download through the second gateway's `/v1/tasks/{id}/artifacts/{key}/content` with the token. The OpenAI Images API on the public gateway returns the second gateway's signed file addresses.

## Limits

- `promptText` is at most 1000 characters (25000 on HappyWan, 45000 on Nano Banana 3, where it is required). Gen-4.5 needs a prompt; Gen-4 Turbo and Aleph 2.0 take an optional one (Aleph needs a prompt or keyframes).
- Gen-4.5 text to video takes `ratio` `1280:720` or `720:1280`; image to video on both video models takes `1280:720`, `720:1280`, `1104:832`, `832:1104`, `960:960` and `1584:672`. On `POST /v1/videos`, `size` must be one of these written as `WIDTHxHEIGHT`.
- Aleph 2.0 edits videos of 2 to 30 seconds with up to 5 keyframes; its deprecated `ratio` field is rejected, use `targetAspectRatio` to expand the frame. Act-Two reference videos are 3 to 30 seconds.
- Gen-4 Image Turbo needs 1 to 3 reference images; Gen-4 Image takes up to 3. A reference `tag` is 3 to 16 letters, digits or underscores starting with a letter, and is named in the prompt as `@tag`. Each request returns one image, so `n` must be 1. Nano Banana 3 takes up to 14 reference images and returns 1 to 4 images (`outputCount`, or `n` on the OpenAI Images API); its `ratio` must be one of the 56 sizes Runway lists (14 per size class). This version does not offer mask edits or SVG designs.
- HappyWan takes 2 to 45 seconds of `duration` and these ratios: 480p `992:432`, `854:480`, `752:560`, `640:640`, `560:752`, `480:854`; 720p `1470:630`, `1280:720`, `1112:834`, `960:960`, `834:1112`, `720:1280`; 1080p `2206:946`, `1920:1080`, `1664:1248`, `1440:1440`, `1248:1664`, `1080:1920`; or `auto_480p`, `auto_720p`, `auto_1080p`. On `POST /v1/videos`, `size` must be one of the sized ratios written as `WIDTHxHEIGHT`. It takes up to 50 reference images and up to 10 reference videos and 10 audio clips. `mode: edit` takes no `duration`, and `edit` / `extend` take only the `auto_` ratios; keyframes (`position` first/last, or a single `promptImage`) cannot be combined with reference videos or audio. HappyWan has no `seed` or `contentModeration`.
- Requests with fields Runway does not document for the model, `callback_url`, or `runway://` upload URIs (files of the gateway's own Runway account) are rejected. Runway's other endpoints (uploads, audio such as `/v1/audio_to_audio` and sound effects, video upscaling, recipes, Characters, workflows, model routers) are not offered.
- Runway generation is not idempotent: a retried submission starts and charges a new task.
