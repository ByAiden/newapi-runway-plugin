// nano_banana_3, happywan and happywan_prime: requests checked against
// Runway's OpenAPI schema and reservations against its price table.
// node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";

const fetched = [];
globalThis.utils = {
  fetch: (request) => {
    fetched.push(request);
    throw new Error("utils.fetch is not available");
  },
};

const plugin = await import("../plugin.js");
const { meta, native, protocols } = plugin;

const BASE = "https://api.dev.runwayml.com";
const ROUTES = { image_upscale: "imageUpscale", text_to_video: "textToVideo", image_to_video: "imageToVideo", video_to_video: "videoToVideo", text_to_image: "textToImage" };
const IMG = "https://example.com/frame.jpg";
const VID = "https://example.com/clip.mp4";
const AUD = "https://example.com/voice.mp3";

function decode(operation, body) {
  return native[ROUTES[operation]]({ method: "POST", path: "/v1/" + operation, params: {}, query: {}, requestHeaders: {}, body: { kind: "json", value: body } });
}

function driver(intent, extra) {
  return Object.assign(
    { requestBody: intent.requestBody, action: intent.action, model: intent.model, upstreamModel: intent.model, baseUrl: BASE, apiKey: "key_test", authHeader: "key_test", upstream: { kind: "vendor" }, config: {}, files: [], publicTaskId: "task_new" },
    extra || {},
  );
}

function submit(operation, body) {
  return plugin.buildSubmitRequest(driver(decode(operation, body)));
}

function credits(operation, body) {
  return plugin.extractUsage(driver(decode(operation, body))).credits;
}

function protocolCtx(body, model, extra) {
  return Object.assign({ method: "POST", path: "", params: {}, query: {}, requestHeaders: {}, body: { kind: "json", value: body }, operation: "generate", model: model, stream: false }, extra || {});
}

test("Prime 4K reserves SDR, HDR and video inputs and settles above the legacy cap", () => {
  const model = "happywan_prime";
  const base = {model, promptText: "lake", duration: 5, ratio: "3840:2160"};
  for (const ratio of ["4410:1890", "3840:2160", "3336:2502", "2880:2880", "2502:3336", "2160:3840", "4096:2160", "auto_4k"]) {
    assert.equal(credits("text_to_video", {...base, ratio}), 255);
    assert.equal(credits("text_to_video", {...base, ratio, dynamicRange: "hdr"}), 295);
  }
  const intent = protocols.openai_video.decodeRequest(protocolCtx({prompt: "x", size: "3840x2160", seconds: 5, dynamicRange: "hdr"}, model));
  assert.equal(plugin.buildSubmitRequest(driver(intent)).body.dynamicRange, "hdr");
  assert.equal(credits("video_to_video", {model, promptText: "x", ratio: "auto_4k", mode: "edit", dynamicRange: "hdr", promptVideo: VID}), 4050);
  assert.equal(plugin.extractUsageOnComplete({model}, {}, {status: "SUCCEEDED", cost: {credits: 4050}}).credits, 4050);
  assert.throws(() => decode("text_to_video", {...base, model:"happywan"}));
  assert.throws(() => decode("text_to_video", {...base, ratio:"auto_1080p", dynamicRange:"hdr"}));
  assert.throws(() => decode("image_to_video", {...base, promptImage: IMG}));
  assert.equal(credits("image_to_video", {...base, promptImage: [{uri: IMG}]}), 255);
});
test("layer outputs share one charge and expose gateway URLs only", () => {
  const v = {model:"nano_banana_3_layers", referenceImages:[{uri:IMG}]};
  assert.equal(credits("text_to_image",v),24);
  assert.throws(()=>decode("text_to_image",{...v, referenceImages:[IMG,IMG]}));
  assert.throws(()=>decode("text_to_image",{...v,outputCount:2}));
  const result = native.taskStatus({artifacts:{"image-1":{url:"/first"}}}, {task_id:"task_x",status:"SUCCESS",data:{status:"SUCCEEDED",output:[IMG],layers:[{uri:IMG,zIndex:2,name:"a.png"}]}});
  assert.equal(result.layers[0].uri,"/first"); assert.equal(result.layers[0].zIndex,2);
  assert.ok(!JSON.stringify(result).includes(IMG));
});
test("upscale preserves the requested resolution and uses image artifacts", () => {
  const v={model:"nano_banana_3_upscale",imageUri:IMG};
  for (const [resolution,price] of [[undefined,6],["2k",6],["4k",12],["8k",35]]) {
    assert.equal(credits("image_upscale",{...v,resolution}), price);
    assert.equal(submit("image_upscale",{...v,resolution}).url,BASE+"/v1/image_upscale");
  }
  assert.throws(()=>decode("image_upscale",{...v,resolution:"1k"}));
  assert.equal(plugin.listArtifacts({status:"SUCCESS", action:"image_upscale", data:{status:"SUCCEEDED",output:[IMG]}})[0].key,"image-1");
});

const bad = (operation, body, pattern) => assert.throws(() => decode(operation, body), pattern);

test("the new models are declared on their routes and protocols", () => {
  for (const model of ["nano_banana_3", "happywan", "happywan_prime"]) assert.ok(meta.models.includes(model), model);
  const routeModels = (path) => meta.routes.find((route) => route.path === path).models;
  assert.deepEqual(routeModels("/v1/text_to_image"), ["gen4_image", "gen4_image_turbo", "nano_banana_3", "nano_banana_3_layers"]);
  for (const path of ["/v1/text_to_video", "/v1/image_to_video", "/v1/video_to_video"]) {
    assert.ok(routeModels(path).includes("happywan") && routeModels(path).includes("happywan_prime"), path);
  }
  assert.ok(!routeModels("/v1/character_performance").includes("happywan"));
  const protocol = (name) => meta.protocols.find((item) => item.name === name).models;
  assert.deepEqual(protocol("openai_video"), ["gen4.5", "gen4_turbo", "happywan", "happywan_prime"]);
  assert.deepEqual(protocol("openai_image"), ["gen4_image", "gen4_image_turbo", "nano_banana_3"]);
  const examples = Object.fromEntries(meta.usageExamples.map((example) => [example.label, example.facts.credits]));
  assert.equal(examples["nano_banana_3 1K"], credits("text_to_image", { model: "nano_banana_3", promptText: "x" }));
  assert.equal(examples["nano_banana_3 4K"], credits("text_to_image", { model: "nano_banana_3", promptText: "x", ratio: "4096:4096" }));
  assert.equal(examples["happywan 720p 5s"], credits("text_to_video", { model: "happywan", promptText: "x" }));
  assert.equal(examples["happywan_prime 1080p 5s"], credits("text_to_video", { model: "happywan_prime", promptText: "x", ratio: "1920:1080" }));
});

test("nano_banana_3 text to image sends ratio and its own fields", () => {
  const request = submit("text_to_image", { model: "nano_banana_3", promptText: " A lighthouse at dusk " });
  assert.equal(request.url, BASE + "/v1/text_to_image");
  assert.equal(request.headers["X-Runway-Version"], "2024-11-06");
  assert.deepEqual(request.body, { model: "nano_banana_3", promptText: "A lighthouse at dusk", ratio: "1024:1024" });
  const full = submit("text_to_image", { model: "nano_banana_3", promptText: "@cat in @room", ratio: "2496:1664", outputCount: 3, thinkingLevel: "high", referenceImages: [{ uri: IMG, tag: "cat" }, "data:image/png;base64,aGk=", { uri: IMG, tag: "room" }] });
  assert.deepEqual(full.body, { model: "nano_banana_3", promptText: "@cat in @room", ratio: "2496:1664", outputCount: 3, thinkingLevel: "high", referenceImages: [{ uri: IMG, tag: "cat" }, { uri: "data:image/png;base64,aGk=" }, { uri: IMG, tag: "room" }] });
  assert.equal(submit("text_to_image", { model: "nano_banana_3", promptText: "x".repeat(45000) }).body.promptText.length, 45000);
});

test("nano_banana_3 reserves 4 / 6 / 12 / 35 credits per image by size class", () => {
  const price = (ratio, outputCount) => credits("text_to_image", Object.assign({ model: "nano_banana_3", promptText: "x", ratio: ratio }, outputCount ? { outputCount: outputCount } : {}));
  for (const ratio of ["1024:1024", "1493:640", "352:2816", "2816:352"]) assert.equal(price(ratio), 4, ratio);
  for (const ratio of ["2048:2048", "3061:1312", "704:5632"]) assert.equal(price(ratio), 6, ratio);
  for (const ratio of ["4096:4096", "6122:2624", "11264:1408"]) assert.equal(price(ratio), 12, ratio);
  for (const ratio of ["8192:8192", "12244:5248", "22528:2816"]) assert.equal(price(ratio), 35, ratio);
  assert.equal(price("1024:1024", 4), 16);
  assert.equal(price("8192:8192", 4), 140);
  assert.equal(price("2048:2048", "2"), 12);
});

test("nano_banana_3 validation follows Runway's schema", () => {
  bad("text_to_image", { model: "nano_banana_3" }, /promptText is required/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x".repeat(45001) }, /at most 45000/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", ratio: "1920:1080" }, /ratio must be one of/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", outputCount: 5 }, /outputCount must be an integer from 1 to 4/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", thinkingLevel: "low" }, /thinkingLevel must be one of minimal, medium, high/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", seed: 1 }, /seed is not supported/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", contentModeration: {} }, /contentModeration is not supported/);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", mask: IMG }, /mask is not supported/);
  const refs = Array.from({ length: 15 }, (_v, index) => IMG + "?" + index);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", referenceImages: refs }, /at most 14/);
  assert.equal(submit("text_to_image", { model: "nano_banana_3", promptText: "x", referenceImages: refs.slice(0, 14) }).body.referenceImages.length, 14);
  bad("text_to_image", { model: "nano_banana_3", promptText: "x", referenceImages: ["runway://upload/1"] }, /runway:\/\//);
});

test("nano_banana_3 on the OpenAI Images API", () => {
  const gen = protocols.openai_image.decodeRequest(protocolCtx({ model: "nano_banana_3", prompt: "A cat", size: "2048x2048", n: 2, thinkingLevel: "minimal", response_format: "b64_json" }, "nano_banana_3"));
  assert.equal(gen.action, "text_to_image");
  assert.deepEqual(plugin.buildSubmitRequest(driver(gen)).body, { model: "nano_banana_3", promptText: "A cat", ratio: "2048:2048", outputCount: 2, thinkingLevel: "minimal" });
  assert.equal(plugin.extractUsage(driver(gen)).credits, 12);
  const edit = protocols.openai_image.decodeRequest(
    protocolCtx(null, "nano_banana_3", { operation: "edit", body: { kind: "multipart", fields: { prompt: ["make it night"] }, files: [{ ref: "request_file:image", field: "image", filename: "a.png", mimeType: "image/png", size: 9 }] } }),
  );
  assert.deepEqual(edit.requestBody.referenceImages, [{ uri: { __fileRef: "request_file:image", encoding: "dataUrl", mimeType: "image/png", maxBytes: 3750000 } }]);
  assert.equal(plugin.extractUsage(driver(edit)).credits, 4);
  assert.throws(() => protocols.openai_image.decodeRequest(protocolCtx({ prompt: "x", n: 5 }, "nano_banana_3")), /outputCount must be an integer from 1 to 4/);
  assert.throws(() => protocols.openai_image.decodeRequest(protocolCtx({ prompt: "x", size: "1920x1080" }, "nano_banana_3")), /size must be one of 1024x1024/);
  assert.throws(() => protocols.openai_image.decodeRequest(protocolCtx({ prompt: "x", mask: IMG }, "nano_banana_3")), /mask is not supported/);
  assert.throws(() => protocols.openai_image.decodeRequest(protocolCtx({ prompt: "x", n: 2 }, "gen4_image")), /n must be 1/);
  const four = { status: "SUCCEEDED", output: ["https://cdn.runway.example/1.png", "https://cdn.runway.example/2.png"] };
  assert.deepEqual(plugin.listArtifacts({ status: "SUCCESS", action: "text_to_image", data: four }).map((item) => item.key), ["image-1", "image-2"]);
  assert.deepEqual(protocols.openai_image.render({}, { status: "SUCCESS", data: four }), { data: [{ url: four.output[0] }, { url: four.output[1] }] });
});

test("happywan text to video sends ratio and duration and passes references", () => {
  const request = submit("text_to_video", { model: "happywan", promptText: "A paper boat" });
  assert.equal(request.url, BASE + "/v1/text_to_video");
  assert.deepEqual(request.body, { model: "happywan", promptText: "A paper boat", ratio: "1280:720", duration: 5 });
  const full = submit("text_to_video", { model: "happywan_prime", promptText: "x", audio: false, ratio: "auto_1080p", duration: "45", references: [IMG, { uri: IMG }], referenceVideos: [{ type: "video", uri: VID }], referenceAudio: [{ type: "audio", uri: AUD }] });
  assert.deepEqual(full.body, { model: "happywan_prime", promptText: "x", audio: false, ratio: "auto_1080p", duration: 45, references: [{ uri: IMG }, { uri: IMG }], referenceVideos: [{ type: "video", uri: VID }], referenceAudio: [{ type: "audio", uri: AUD }] });
});

test("happywan reserves output seconds plus input video by tier", () => {
  const price = (operation, body) => credits(operation, body);
  const t2v = (model, ratio, duration) => price("text_to_video", { model: model, promptText: "x", ratio: ratio, duration: duration });
  assert.equal(t2v("happywan", "854:480", 5), 25);
  assert.equal(t2v("happywan", "auto_480p", 10), 50);
  assert.equal(t2v("happywan", "1280:720", 5), 50);
  assert.equal(t2v("happywan", "1920:1080", 5), 100);
  assert.equal(t2v("happywan_prime", "992:432", 5), 34);
  assert.equal(t2v("happywan_prime", "960:960", 5), 70);
  assert.equal(t2v("happywan_prime", "auto_1080p", 5), 140);
  assert.equal(t2v("happywan_prime", "640:640", 3), 20.4);
  // Reference images and audio add nothing; reference videos reserve 45 s of input.
  assert.equal(price("text_to_video", { model: "happywan", promptText: "x", references: [IMG], referenceAudio: [AUD] }), 50);
  assert.equal(price("text_to_video", { model: "happywan", promptText: "x", ratio: "854:480", referenceVideos: [VID] }), 5 * 5 + 5 * 45);
  assert.equal(price("text_to_video", { model: "happywan_prime", promptText: "x", ratio: "854:480", referenceVideos: [VID] }), 34 + 183.6);
  assert.equal(price("image_to_video", { model: "happywan_prime", promptText: "x", promptImage: [{ uri: IMG }], ratio: "1280:720", referenceVideos: [VID] }), 70 + 378);
  // Video to video: the input video is billed; an edit is as long as the input.
  assert.equal(price("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID }), 10 * 5 + 10 * 45);
  assert.equal(price("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "extend", ratio: "auto_480p", duration: 8 }), 40 + 225);
  assert.equal(price("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "edit", ratio: "auto_1080p" }), 20 * 45 + 20 * 45);
  assert.equal(price("video_to_video", { model: "happywan_prime", promptText: "x", promptVideo: VID, mode: "edit", ratio: "auto_1080p" }), 2016);
  assert.equal(price("video_to_video", { model: "happywan_prime", promptText: "x", promptVideo: VID, mode: "edit", ratio: "auto_720p" }), 14 * 45 + 8.4 * 45);
});

test("happywan image and video to video bodies", () => {
  const first = submit("image_to_video", { model: "happywan", promptText: "x", promptImage: IMG });
  assert.equal(first.url, BASE + "/v1/image_to_video");
  assert.deepEqual(first.body, { model: "happywan", promptText: "x", promptImage: IMG, ratio: "auto_720p", duration: 5 });
  const keyframes = submit("image_to_video", { model: "happywan", promptText: "x", promptImage: [{ uri: IMG, position: "first" }, { uri: IMG, position: "last" }], ratio: "1080:1920", duration: 12, audio: "true" });
  assert.deepEqual(keyframes.body, { model: "happywan", promptText: "x", promptImage: [{ uri: IMG, position: "first" }, { uri: IMG, position: "last" }], audio: true, ratio: "1080:1920", duration: 12 });
  const refs = submit("image_to_video", { model: "happywan", promptText: "x", promptImage: [IMG, { uri: IMG }], referenceAudio: [AUD] });
  assert.deepEqual(refs.body.promptImage, [{ uri: IMG }, { uri: IMG }]);
  assert.deepEqual(refs.body.referenceAudio, [{ type: "audio", uri: AUD }]);
  const edit = submit("video_to_video", { model: "happywan_prime", promptText: "make it snow", promptVideo: VID, mode: "edit", ratio: "auto_480p", references: [IMG] });
  assert.equal(edit.url, BASE + "/v1/video_to_video");
  assert.deepEqual(edit.body, { model: "happywan_prime", promptText: "make it snow", promptVideo: VID, mode: "edit", ratio: "auto_480p", references: [{ uri: IMG }] });
  const reference = submit("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, referenceVideos: Array(9).fill(VID) });
  assert.deepEqual(reference.body.ratio, "auto_720p");
  assert.equal(reference.body.duration, 5);
});

test("happywan validation follows Runway's schema", () => {
  bad("text_to_video", { model: "happywan" }, /promptText is required/);
  bad("text_to_video", { model: "happywan", promptText: "x".repeat(25001) }, /at most 25000/);
  bad("text_to_video", { model: "happywan", promptText: "x", duration: 46 }, /from 2 to 45/);
  bad("text_to_video", { model: "happywan", promptText: "x", duration: 1 }, /from 2 to 45/);
  bad("text_to_video", { model: "happywan", promptText: "x", ratio: "1584:672" }, /ratio must be one of/);
  bad("text_to_video", { model: "happywan", promptText: "x", seed: 1 }, /seed is not supported/);
  bad("text_to_video", { model: "happywan", promptText: "x", promptImage: IMG }, /promptImage is not supported/);
  bad("text_to_video", { model: "happywan", promptText: "x", audio: "yes" }, /audio must be true or false/);
  bad("text_to_video", { model: "happywan", promptText: "x", referenceVideos: Array(11).fill(VID) }, /at most 10/);
  bad("text_to_video", { model: "happywan", promptText: "x", referenceVideos: [{ type: "audio", uri: AUD }] }, /type must be video/);
  bad("text_to_video", { model: "happywan", promptText: "x", references: [{ uri: IMG, tag: "cat" }] }, /tag is not supported/);
  bad("image_to_video", { model: "happywan", promptText: "x" }, /promptImage is required/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: IMG, references: [IMG] }, /references is not supported/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: [{ uri: IMG, position: "first" }, { uri: IMG }] }, /cannot mix keyframes/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: [{ uri: IMG, position: "first" }, { uri: IMG, position: "first" }] }, /more than one first/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: IMG, referenceVideos: [VID] }, /not supported with keyframes/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: [{ uri: IMG, position: "last" }], referenceAudio: [AUD] }, /not supported with keyframes/);
  bad("image_to_video", { model: "happywan", promptText: "x", promptImage: [] }, /1 to 50/);
  bad("video_to_video", { model: "happywan", promptText: "x" }, /promptVideo is required/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "remix" }, /mode must be one of reference, edit, extend/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "edit", duration: 5 }, /duration is not supported with mode edit/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "edit", ratio: "1280:720" }, /ratio must be one of auto_480p, auto_720p, auto_1080p/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "extend", references: [IMG] }, /references are not supported with mode extend/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "extend", referenceAudio: [AUD] }, /referenceAudio is not supported with mode extend/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, mode: "edit", referenceVideos: [VID] }, /referenceVideos need mode reference/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID, referenceVideos: Array(10).fill(VID) }, /at most 9/);
  bad("video_to_video", { model: "happywan", promptText: "x", promptVideo: "runway://upload/1" }, /runway:\/\//);
  assert.throws(() => decode("text_to_image", { model: "happywan", promptText: "x" }), /happywan does not serve \/v1\/text_to_image/);
  assert.throws(() => decode("text_to_video", { model: "nano_banana_3", promptText: "x" }), /nano_banana_3 does not serve \/v1\/text_to_video/);
});

test("a mapped alias reaches HappyWan and the host-less fallback picks the endpoint", () => {
  const alias = decode("video_to_video", { model: "my-video", promptText: "x", videoUri: VID });
  assert.throws(() => plugin.buildSubmitRequest(driver(alias, { upstreamModel: "happywan" })), /videoUri is not supported/);
  const intent = decode("video_to_video", { model: "happywan", promptText: "x", promptVideo: VID });
  const ctx = driver(intent);
  delete ctx.action;
  assert.equal(plugin.buildSubmitRequest(ctx).action, "video_to_video");
  const image = driver(decode("image_to_video", { model: "happywan", promptText: "x", promptImage: IMG }));
  delete image.action;
  assert.equal(plugin.buildSubmitRequest(image).action, "image_to_video");
});

test("happywan on the OpenAI video API", () => {
  const t2v = protocols.openai_video.decodeRequest(protocolCtx({ model: "happywan", prompt: "A boat", seconds: "12", size: "1920x1080", audio: "false" }, "happywan"));
  assert.equal(t2v.action, "text_to_video");
  assert.deepEqual(plugin.buildSubmitRequest(driver(t2v)).body, { model: "happywan", promptText: "A boat", audio: false, ratio: "1920:1080", duration: 12 });
  assert.equal(plugin.extractUsage(driver(t2v)).credits, 240);
  const i2v = protocols.openai_video.decodeRequest(protocolCtx({ prompt: "A boat", input_reference: { image_url: IMG }, ratio: "auto_480p" }, "happywan_prime"));
  assert.equal(i2v.action, "image_to_video");
  assert.deepEqual(plugin.buildSubmitRequest(driver(i2v)).body, { model: "happywan_prime", promptText: "A boat", promptImage: IMG, ratio: "auto_480p", duration: 5 });
  assert.equal(plugin.extractUsage(driver(i2v)).credits, 34);
  assert.throws(() => protocols.openai_video.decodeRequest(protocolCtx({ prompt: "x", seed: 1 }, "happywan")), /seed is not supported/);
  assert.throws(() => protocols.openai_video.decodeRequest(protocolCtx({ prompt: "x", size: "1584x672" }, "happywan")), /size must be one of 992x432/);
  assert.throws(() => protocols.openai_video.decodeRequest(protocolCtx({ prompt: "x", seconds: 60 }, "happywan")), /from 2 to 45/);
});

test("settlement keeps reading Runway's cost.credits, fractional ones included", () => {
  const done = (value) => ({ id: "rw-9", status: "SUCCEEDED", output: ["https://cdn.runway.example/out.mp4"], cost: { credits: value } });
  assert.deepEqual(plugin.extractUsageOnComplete({}, {}, done(34)), { credits: 34 });
  assert.deepEqual(plugin.extractUsageOnComplete({}, {}, done(217.6)), { credits: 217.6 });
  assert.deepEqual(plugin.extractUsageOnComplete({}, {}, done(2100)), { credits: 2040 });
  assert.equal(fetched.length, 0);
});

test("New API upstream: HappyWan and nano_banana_3 go to the gateway routes", () => {
  const ctx = (operation, body) => driver(decode(operation, body), { baseUrl: "https://middle.example.com", authHeader: "Bearer sk-middle", upstream: { kind: "new_api" } });
  assert.throws(() => plugin.buildSubmitRequest(ctx("video_to_video", { model: "happywan", promptText: "x", promptVideo: { task_id: "task_a" } })), /not available/);
  const intent = decode("video_to_video", { model: "happywan", promptText: "x", promptVideo: { task_id: "task_a" } });
  assert.deepEqual(intent.originTaskIds, ["task_a"]);
  const request = plugin.buildSubmitRequest(driver(intent, { baseUrl: "https://middle.example.com", authHeader: "Bearer sk-middle", upstream: { kind: "new_api" }, originTasks: [{ taskId: "task_a", upstreamTaskId: "task_mid_a" }] }));
  assert.equal(request.url, "https://middle.example.com/" + meta.key + "/v1/video_to_video");
  assert.deepEqual(request.body.promptVideo, { task_id: "task_mid_a" });
  assert.deepEqual(request.headers, { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer sk-middle" });
  const image = plugin.buildSubmitRequest(ctx("text_to_image", { model: "nano_banana_3", promptText: "x", ratio: "4096:4096" }));
  assert.equal(image.url, "https://middle.example.com/" + meta.key + "/v1/text_to_image");
  assert.equal(plugin.extractUsage(ctx("text_to_image", { model: "nano_banana_3", promptText: "x", ratio: "4096:4096" })).credits, 12);
});
