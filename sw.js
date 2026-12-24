// Offline-first: tải sẵn toàn bộ vỏ app, sau đó đọc từ bộ nhớ đệm.
// Tăng VERSION mỗi khi phát hành để người dùng nhận bản mới.
const VERSION = 'm-studio-0.15.0';
const SHELL = {
  './': '533f5aebf781',
  'index.html': '533f5aebf781',
  'manifest.json': '64557269b6f5',
  'assets/demo/clip-a.jpg': '8c517bdb6729',
  'assets/demo/clip-a.webm': '767ff1fd61b1',
  'assets/demo/clip-b.jpg': 'ebf334443829',
  'assets/demo/clip-b.webm': 'a0daca165cac',
  'assets/demo/clip-c.jpg': 'ee631585c0a4',
  'assets/demo/clip-c.webm': '6536996b2daa',
  'assets/demo/music-120bpm.mp3': 'd14dd4b8586d',
  'assets/demo/photo-d.jpg': '4303d3109919',
  'assets/fonts/bangers-latin-400-normal.woff2': '04f54ff42ea2',
  'assets/fonts/bangers-vietnamese-400-normal.woff2': '3275f18f3783',
  'assets/fonts/be-vietnam-pro-latin-400-normal.woff2': '03d1b589cff1',
  'assets/fonts/be-vietnam-pro-latin-600-normal.woff2': '9503dec2a7c5',
  'assets/fonts/be-vietnam-pro-latin-800-italic.woff2': 'fe0de6d97532',
  'assets/fonts/be-vietnam-pro-vietnamese-400-normal.woff2': 'dc085e2fba34',
  'assets/fonts/be-vietnam-pro-vietnamese-600-normal.woff2': '97658c6f9a38',
  'assets/fonts/be-vietnam-pro-vietnamese-800-italic.woff2': '0dc6f2e81da6',
  'assets/fonts/charm-latin-700-normal.woff2': '8ba4eaea3542',
  'assets/fonts/charm-vietnamese-700-normal.woff2': '458d0f0c5097',
  'assets/fonts/dancing-script-latin-600-normal.woff2': 'c5fbb04a373e',
  'assets/fonts/dancing-script-vietnamese-600-normal.woff2': '19bd20b8449c',
  'assets/fonts/oswald-latin-600-normal.woff2': 'f6cb541f4d97',
  'assets/fonts/oswald-vietnamese-600-normal.woff2': '79c8db81d802',
  'assets/fonts/playfair-display-latin-600-normal.woff2': '5d2286941a6b',
  'assets/fonts/playfair-display-vietnamese-600-normal.woff2': 'fdfc3667172f',
  'assets/icons/emblem.webp': 'f656bf9af3fb',
  'assets/icons/icon-192.png': 'dcf40b23d589',
  'assets/icons/icon-512.png': 'f4490799c6a6',
  'assets/icons/mark-192.png': '0c3bbd5c48db',
  'assets/icons/maskable-192.png': 'f696bb338018',
  'assets/icons/maskable-512.png': '420247996757',
  'assets/icons/mini-32.png': '21b18dbdfe01',
  'assets/icons/mini-48.png': '0a9dbd80b8c0',
  'assets/icons/mini-96.png': 'b5ad973eb7c4',
  'assets/icons/mini-maskable-192.png': '7afe4d5a6bbf',
  'assets/luts/film-fade.cube': 'b01074cbd058',
  'assets/luts/jade.cube': '71b342c70796',
  'assets/luts/noir.cube': 'c180e7942236',
  'assets/luts/teal-orange.cube': '3420eda3202c',
  'assets/luts/warm-gold.cube': '454a8df3b650',
  'assets/presets/presets_090.json': '01b64515d1fb',
  'assets/presets/templates.json': '4ee8795808b5',
  'assets/thumbs/fx-bass_flash.webp': 'fb3ae86c6361',
  'assets/thumbs/fx-beatBounce.webp': '92b8fa26b879',
  'assets/thumbs/fx-blur.webp': '3649ac9fdc80',
  'assets/thumbs/fx-bodyAura.webp': '006f6e9a8223',
  'assets/thumbs/fx-bodyBlur.webp': 'ba53f003896e',
  'assets/thumbs/fx-bodyClones.webp': '0f39297f9ee4',
  'assets/thumbs/fx-bodyMono.webp': 'e1ccfb57857f',
  'assets/thumbs/fx-bodyOutline.webp': '8033e5f4cc43',
  'assets/thumbs/fx-bodySpot.webp': 'c07fccacd48a',
  'assets/thumbs/fx-bokeh.webp': '0fdaeb15c5d4',
  'assets/thumbs/fx-butterflies.webp': '43871bbb675e',
  'assets/thumbs/fx-chroma.webp': '7ab1a97e22eb',
  'assets/thumbs/fx-chromatic_glow.webp': '629226760df4',
  'assets/thumbs/fx-cineFrame.webp': '51f742b7fa94',
  'assets/thumbs/fx-cinematic_fog.webp': '07bb2a736473',
  'assets/thumbs/fx-crt.webp': '48111557fe40',
  'assets/thumbs/fx-digital_glitch.webp': '7b7e35af1169',
  'assets/thumbs/fx-duotone.webp': '0d67660f4064',
  'assets/thumbs/fx-ember_sparks.webp': 'a297a76b20d5',
  'assets/thumbs/fx-filmGrain.webp': '9a4f17d87869',
  'assets/thumbs/fx-fisheye.webp': '3c75ea4c8bf1',
  'assets/thumbs/fx-flare.webp': '7b8f0ebf6c5e',
  'assets/thumbs/fx-flash.webp': 'a5fca70fc9ee',
  'assets/thumbs/fx-fog.webp': 'f1dd12ed8c3b',
  'assets/thumbs/fx-ghostShake.webp': '931c1ae75823',
  'assets/thumbs/fx-glitch.webp': 'a8331f9945e2',
  'assets/thumbs/fx-glow.webp': 'd17146a09659',
  'assets/thumbs/fx-gridPop.webp': '599456e135cb',
  'assets/thumbs/fx-halftone.webp': 'da24f42a1602',
  'assets/thumbs/fx-handheld_shake.webp': '3e1f582e792e',
  'assets/thumbs/fx-impact.webp': '73af796c9f14',
  'assets/thumbs/fx-impact_flash_arc.webp': '1eed24a01547',
  'assets/thumbs/fx-impact_shake.webp': '25c4b1ddd6bb',
  'assets/thumbs/fx-inkWash.webp': '53bfdf59359f',
  'assets/thumbs/fx-kaleido.webp': 'be3f4dc32929',
  'assets/thumbs/fx-leaves.webp': 'ca314d159e98',
  'assets/thumbs/fx-lightLeak.webp': 'fde7f4c1f7a0',
  'assets/thumbs/fx-lightTrails.webp': '42e46964cda0',
  'assets/thumbs/fx-light_leak.webp': '066ac5142ecd',
  'assets/thumbs/fx-lightning_arc.webp': '3f55b0120f42',
  'assets/thumbs/fx-mirrorTwin.webp': '9429bf425e73',
  'assets/thumbs/fx-mirror_body_split.webp': '85cd7463fe16',
  'assets/thumbs/fx-motion_clone_trail.webp': 'ee358fda6c4d',
  'assets/thumbs/fx-neon_body_outline.webp': '19b98524cc0f',
  'assets/thumbs/fx-oldFilm.webp': '9dca3325ce3b',
  'assets/thumbs/fx-particles.webp': 'e6e6e8ed5f19',
  'assets/thumbs/fx-petals.webp': '853ab713e1b6',
  'assets/thumbs/fx-pixel.webp': '30911df6ae82',
  'assets/thumbs/fx-prism.webp': '724697cadce0',
  'assets/thumbs/fx-pull_in_hole.webp': '1b45284c1d52',
  'assets/thumbs/fx-rain.webp': '73be2ad6d832',
  'assets/thumbs/fx-rays.webp': '868590145209',
  'assets/thumbs/fx-rec_camera.webp': '9343f53fb929',
  'assets/thumbs/fx-rgbSplit.webp': '6264bc55774b',
  'assets/thumbs/fx-rgb_split_glitch.webp': '179393a0e253',
  'assets/thumbs/fx-shake.webp': '407ac363f43e',
  'assets/thumbs/fx-shards.webp': 'bb5cf42709d4',
  'assets/thumbs/fx-shockwave_ring.webp': '7313129ab889',
  'assets/thumbs/fx-sketch.webp': '3069852ed035',
  'assets/thumbs/fx-skinBright.webp': 'b5233b355105',
  'assets/thumbs/fx-skinSmooth.webp': 'b4926c11ba45',
  'assets/thumbs/fx-smear.webp': '8381b680f399',
  'assets/thumbs/fx-snow.webp': '1734e8037637',
  'assets/thumbs/fx-soft_glow.webp': 'f1690843ffa4',
  'assets/thumbs/fx-sparkle_blink.webp': '3ef371e89f3b',
  'assets/thumbs/fx-sparks.webp': '26a8a6fd29ff',
  'assets/thumbs/fx-spinBlur.webp': '274c812e115c',
  'assets/thumbs/fx-stars.webp': 'e6eb5d80ec81',
  'assets/thumbs/fx-subject_color_pop.webp': 'b07f212efb58',
  'assets/thumbs/fx-text_pop_typewriter.webp': '231825ab1fca',
  'assets/thumbs/fx-thermal.webp': '56fa7ca0f6ba',
  'assets/thumbs/fx-trio.webp': '1589a0560364',
  'assets/thumbs/fx-velocity_curve.webp': '68981eeb97ed',
  'assets/thumbs/fx-vhs.webp': '9715fda2a3c1',
  'assets/thumbs/fx-vintage_film.webp': '784054bffd64',
  'assets/thumbs/fx-wave.webp': 'bfb6cfe255b7',
  'assets/thumbs/fx-windRush.webp': 'e7af384590e7',
  'assets/thumbs/fx-zoom_pop.webp': '4493765b71b4',
  'assets/thumbs/look-beach.webp': 'fe8eb95a8797',
  'assets/thumbs/look-cinema.webp': '3495d449410e',
  'assets/thumbs/look-city.webp': '9086bc3fd878',
  'assets/thumbs/look-classic.webp': 'bcd0eefe8786',
  'assets/thumbs/look-drama.webp': '5c5b00549c70',
  'assets/thumbs/look-dusk.webp': '7a6b44cfea4f',
  'assets/thumbs/look-food.webp': '41cfd01d5c9f',
  'assets/thumbs/look-forest.webp': '88e7afbc1836',
  'assets/thumbs/look-nostalgia.webp': '79f5039dbf5d',
  'assets/thumbs/look-portrait.webp': '9acd7a5a89e6',
  'assets/thumbs/look-romance.webp': '732f167017e9',
  'assets/thumbs/look-travel.webp': 'bf34b25d56dc',
  'assets/thumbs/lut-autumn.webp': 'adea6fce18d7',
  'assets/thumbs/lut-bleach.webp': '0c7bfd170c30',
  'assets/thumbs/lut-clear.webp': '31d060851a0b',
  'assets/thumbs/lut-deep-sea.webp': 'c88f741e21cb',
  'assets/thumbs/lut-film-fade.webp': '7d7aa465263c',
  'assets/thumbs/lut-jade.webp': '2e11d27859ec',
  'assets/thumbs/lut-matcha.webp': '9bc56d8b38a4',
  'assets/thumbs/lut-midnight.webp': '36d81d5990d3',
  'assets/thumbs/lut-milk.webp': 'b944154eaf97',
  'assets/thumbs/lut-mine.webp': 'cc92b0a62416',
  'assets/thumbs/lut-neon.webp': 'da191f6da733',
  'assets/thumbs/lut-night-ride.webp': '3c5ef2f198a6',
  'assets/thumbs/lut-noir.webp': '5921469b7914',
  'assets/thumbs/lut-ocean.webp': 'd03ae9aaa77f',
  'assets/thumbs/lut-peach.webp': 'f5a755838b9a',
  'assets/thumbs/lut-polaroid.webp': '1ea42760080b',
  'assets/thumbs/lut-sakura.webp': 'db2d15f95ca6',
  'assets/thumbs/lut-sepia.webp': 'f82acf55ec44',
  'assets/thumbs/lut-silver.webp': '1736b0f1b0b6',
  'assets/thumbs/lut-sunset.webp': 'e1f16adfe0ad',
  'assets/thumbs/lut-teal-orange.webp': '4dc20975c32c',
  'assets/thumbs/lut-vivid.webp': '3c72be8ebd30',
  'assets/thumbs/lut-warm-gold.webp': '9e56fc24229e',
  'assets/thumbs/mine.webp': '643435b43625',
  'assets/thumbs/pack-beat-15.webp': 'b6fafc71ba00',
  'assets/thumbs/pack-beat-45.webp': 'b7874fe63f94',
  'assets/thumbs/pack-beat-60.webp': '1692a545287f',
  'assets/thumbs/pack-bokeh_text_scatter.webp': '079ea614eecf',
  'assets/thumbs/pack-bw_invert_scan.webp': 'a2b9c90a2850',
  'assets/thumbs/pack-cinema-15.webp': 'd2f2f5861542',
  'assets/thumbs/pack-cinema-45.webp': 'a0d1d384e1ff',
  'assets/thumbs/pack-cinema-60.webp': '2e6f7fc6052d',
  'assets/thumbs/pack-clean-15.webp': '83a698cdd458',
  'assets/thumbs/pack-clean-45.webp': '9220b2d603b4',
  'assets/thumbs/pack-clean-60.webp': '17c034122304',
  'assets/thumbs/pack-memory-15.webp': 'a5d7122b0a2e',
  'assets/thumbs/pack-memory-45.webp': 'a96e2229491f',
  'assets/thumbs/pack-memory-60.webp': 'bbb7ce5a1f5b',
  'assets/thumbs/pack-road_vibrant_ramp.webp': '519110b30138',
  'assets/thumbs/pack-split_flash_doc.webp': '77c1d1f284f3',
  'assets/thumbs/pack-torn_paper_sunset.webp': '786ef754efcc',
  'assets/thumbs/tr-blinds.webp': 'b4f03322c8a2',
  'assets/thumbs/tr-blurFade.webp': '4e6f7237933e',
  'assets/thumbs/tr-circle.webp': '007bb48a081f',
  'assets/thumbs/tr-clock.webp': '37262756f044',
  'assets/thumbs/tr-cover.webp': '9314902ec393',
  'assets/thumbs/tr-diamond.webp': 'c3453ac896c5',
  'assets/thumbs/tr-dissolve.webp': '95bd58882e24',
  'assets/thumbs/tr-doors.webp': '61ff21773bd3',
  'assets/thumbs/tr-fade.webp': '315529352b11',
  'assets/thumbs/tr-film_roll.webp': '8a002e5a2f12',
  'assets/thumbs/tr-flash.webp': '4df72be06f26',
  'assets/thumbs/tr-glitch.webp': '1c9646637f62',
  'assets/thumbs/tr-ink.webp': 'b4cf5bd534db',
  'assets/thumbs/tr-lightLeak.webp': 'b200d016172f',
  'assets/thumbs/tr-lineWipe.webp': '3552c0d218d5',
  'assets/thumbs/tr-mirror_slide.webp': '42df54bfa24e',
  'assets/thumbs/tr-pixel.webp': '4c8036275c0d',
  'assets/thumbs/tr-push.webp': 'fa571b29e4f0',
  'assets/thumbs/tr-shake.webp': '97f392fc7a91',
  'assets/thumbs/tr-shrink.webp': 'cdcd8e450f1e',
  'assets/thumbs/tr-slash_wipe.webp': '200e53ae9cf5',
  'assets/thumbs/tr-slide.webp': '407ea130ee10',
  'assets/thumbs/tr-spin.webp': 'ccc3c4660895',
  'assets/thumbs/tr-strips.webp': '5be5684b247a',
  'assets/thumbs/tr-whip.webp': '45c430159552',
  'assets/thumbs/tr-whip_pan.webp': '836092f34a3d',
  'assets/thumbs/tr-white_flash.webp': 'c3292f890e9b',
  'assets/thumbs/tr-wipe.webp': 'd5afba891fe7',
  'assets/thumbs/tr-zoom.webp': 'd432cb840ed8',
  'assets/thumbs/tr-zoom_through.webp': '111d2538a33d',
  'src/app/owner.js': '01a51c8727da',
  'src/app/store.js': '51e53aa1f7a2',
  'src/app/update.js': '7063b39b0a8a',
  'src/app/version.js': '6bc7e80ce725',
  'src/audio/analyse.js': '8d68b452c81a',
  'src/core/animation/keyframes.js': 'ee0a24f294f3',
  'src/core/animation/motions.js': '99ecfd919ceb',
  'src/core/audio/beats.js': '2af5c02a36b0',
  'src/core/audio/mix.js': '756badf2fe8d',
  'src/core/audio/sfx.js': 'afad2767b798',
  'src/core/audio/speech.js': '68c882b46ff9',
  'src/core/auto/auto-edit.js': 'd428356e5837',
  'src/core/auto/my-template.js': 'a314da73820b',
  'src/core/auto/overrides.js': '8b56ea3781ea',
  'src/core/cache/hash.js': 'f46c1feb0299',
  'src/core/color/grade.js': 'ce1717dbd68d',
  'src/core/color/presets.js': 'b8a88d979fa5',
  'src/core/export/caption.js': '4c4a110b189c',
  'src/core/export/output.js': '05fdf0649723',
  'src/core/export/plan.js': 'be609120acb1',
  'src/core/export/reverse-plan.js': '8d971044c7f2',
  'src/core/lut/builtin.js': '41ccec3f676e',
  'src/core/lut/cube.js': '950c694f5fcb',
  'src/core/lut/recipes.js': 'f31c380eea21',
  'src/core/project/defaults.js': '7fba53a40d91',
  'src/core/project/migrate.js': 'fac12f707797',
  'src/core/project/validate.js': '20c3ef69dbae',
  'src/core/reel/math.js': '1c7051946b5d',
  'src/core/reel/reel-edit.js': '88f457520067',
  'src/core/reel/reel.js': '34203f9a3759',
  'src/core/text/captions.js': 'e00c1d853fe5',
  'src/core/text/styles.js': 'c8db7e235ab1',
  'src/core/timeline/beat-tools.js': '05c10e90574d',
  'src/core/timeline/clip-tools.js': '7bdc55c68dca',
  'src/core/timeline/convert.js': '6aa048d7eabf',
  'src/core/timeline/cover.js': 'fc0305134b10',
  'src/core/timeline/edit.js': '641dba290e0d',
  'src/core/timeline/edited.js': 'bf2f2619fbf8',
  'src/core/timeline/grade-tools.js': '47346575d729',
  'src/core/timeline/layer-tools.js': '44b0ec49213b',
  'src/core/timeline/locks.js': '0a37a6962c9b',
  'src/core/timeline/presets.js': '3b489b802481',
  'src/core/timeline/rhythm.js': '1fb7c26b8d09',
  'src/core/timeline/source.js': '79753486bc0e',
  'src/core/timeline/speed.js': 'c147c570d50a',
  'src/core/timeline/swap-media.js': '2fea98e38c94',
  'src/core/timeline/time.js': '82d528ea2136',
  'src/core/timeline/tracks.js': '33d06976a06b',
  'src/core/video/motion.js': '844a5a477f40',
  'src/core/video/steady.js': 'bc77f2de7e03',
  'src/export/chunks.js': '62122eabd16a',
  'src/export/disk.js': '452e78212dd4',
  'src/export/encoder-check.js': '73487e370c8c',
  'src/export/engine.js': '58bf544eb29f',
  'src/export/job.js': '105cbfe8c5c2',
  'src/export/reverse.js': 'ccbc34c8c205',
  'src/export/sources.js': 'd36cac601a8b',
  'src/export/steady.js': 'edd333bf2c00',
  'src/main.js': 'fdc88185466b',
  'src/media/face-files.js': '6501151b36b2',
  'src/media/import.js': '698917e91e2e',
  'src/media/pictures.js': 'f22fd14dafd3',
  'src/media/reverse.js': '1db5e1d7576c',
  'src/media/sounds.js': '23a5bcf533e1',
  'src/media/steady.js': '94dbf5e237e1',
  'src/media/thumbs.js': 'ecdef0c02db2',
  'src/preview/clip.js': 'e7621bc22503',
  'src/preview/player.js': '88ebb881af65',
  'src/render/compositor.js': '277cc6c51c1d',
  'src/render/cover.js': 'cf0ce16cbed4',
  'src/render/effect-spec.js': '97a8f434f90d',
  'src/render/effects-adapter.js': 'bd8a4dafa7fa',
  'src/render/effects_library.js': 'c021e86c8179',
  'src/render/look.js': '72bc1f74cbc2',
  'src/render/pack-catalog.js': 'cfbdc0a9227b',
  'src/render/stickers.js': 'd222b5ee9a4e',
  'src/render/template-render.js': 'c7664124f5f8',
  'src/render/transitions.js': '200e644dddb3',
  'src/render/watermark.js': '8a09f94984dc',
  'src/render/webgl/effects.js': 'fcf7e5160c3e',
  'src/render/webgl/face.js': '62fe664a9025',
  'src/render/webgl/pass-prelude.js': '762582073c84',
  'src/render/webgl/person.js': 'fbf7cf8ddb36',
  'src/render/webgl/reel-pass.js': '23a8e101ab78',
  'src/storage/db.js': 'fa375dab0242',
  'src/storage/device.js': 'd6a3b80948a3',
  'src/storage/files.js': '4fea461e99b0',
  'src/storage/packs.js': 'e7c584a0be69',
  'src/ui/about.js': 'a207166496f4',
  'src/ui/add-menu.js': 'e5ce25d2e6d5',
  'src/ui/auto.js': 'a931ce624c86',
  'src/ui/beat-detect.js': '6d24bfb40273',
  'src/ui/cards.js': '1c8b24f95454',
  'src/ui/compare.js': '19692dfc7814',
  'src/ui/confirm.js': 'fcdad2ceef75',
  'src/ui/cover.js': 'fc549a82cb80',
  'src/ui/dom.js': '8d5adc0a41dc',
  'src/ui/drawer.js': '7605fe6d26fd',
  'src/ui/drawers/effects.js': 'c11748e3e6e4',
  'src/ui/drawers/look.js': '70eb28a3a23c',
  'src/ui/drawers/templates.js': '2a39456584d6',
  'src/ui/export-screen.js': '98ca7b383526',
  'src/ui/export-settings.js': 'aa2022a26c5e',
  'src/ui/fields.js': '12324d38b3c3',
  'src/ui/home.js': 'ea23d282cd35',
  'src/ui/media-pick.js': '0adc961cac7e',
  'src/ui/my-templates.js': 'd5fd7efab50c',
  'src/ui/packs.js': '17000cce721e',
  'src/ui/preview-grip.js': 'ccbff3b2f0a3',
  'src/ui/quick-sheets.js': '54ae49637355',
  'src/ui/report.js': '03b52f82a097',
  'src/ui/share-tray.js': '50fce2e87b18',
  'src/ui/sheet.js': 'e7f3a3504314',
  'src/ui/tabs/audio.js': '83cef57a722c',
  'src/ui/tabs/caption.js': '39b3c0d4529e',
  'src/ui/tabs/edit.js': '46e113d08a1c',
  'src/ui/tabs/effects.js': '6ade774ee47f',
  'src/ui/tabs/layer.js': 'a40de02d5963',
  'src/ui/timeline/timeline.js': '82119f0cbfd4',
  'src/ui/tools/art-tools.js': 'd63a23b83ae9',
  'src/ui/tools/caption-tools.js': '0a77075ff48a',
  'src/ui/tools/effect-panel.js': '73fcadee108f',
  'src/ui/tools/frame-picker.js': '4ed36c6aa247',
  'src/ui/tools/grade-panel.js': 'dcf7430bf1ed',
  'src/ui/tools/motion-panel.js': '2f0dc6f1eab6',
  'src/ui/tools/picture.js': '48ff1e14d35d',
  'src/ui/tools/reel-panel.js': 'cd93192befbd',
  'src/ui/tools/sound-tools.js': 'f0c78bd8edc3',
  'src/ui/tools/speed-panel.js': '40362a92f59e',
  'src/ui/tools/swap-tools.js': 'ec2f0c4f3df9',
  'src/ui/update-bar.js': 'b3ce6b0e0e54',
  'src/ui/working.js': '75debe2ca265',
  'src/workers/beat.worker.js': '9e646f27a086',
  'src/workers/export.worker.js': '437d26fc337d',
  'src/workers/reverse.worker.js': '956d6114cd07',
  'src/workers/steady.worker.js': '7e9f8a134eae',
  'styles/components.css': '6b34cd79199d',
  'styles/layout.css': 'd9f28853d935',
  'styles/tokens.css': '91148c03725d',
  'schema/project.sample.json': 'fab9b99b7975',
  'schema/project.schema.json': 'edd30452a239',
  'schema/template.schema.json': '3791e07bf0b5',
  'vendor/face/face.bin': 'a29815ec65be',
  'vendor/face/face.wasm': '316f005350fe',
  'vendor/mediabunny/mediabunny.min.js': 'e3792bdb58f6',
};

const WORKERS = 6;
const TRIES = 4;
const STALL_MS = 12000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    install()
      .then(() => caches.keys())
      // Bản 0.5.0 trở về trước không có nút cập nhật nên phải tự thay chúng; các bản sau chờ người dùng bấm.
      .then((keys) => (keys.some((k) => /^m-studio-0\.[0-5]\./.test(k)) ? self.skipWaiting() : null)),
  );
});

// Tệp không đổi thì chép từ bản đang dùng, tệp đã tải ở lần dở dang trước thì giữ lại. Chỉ tải phần còn thiếu.
async function install() {
  const cache = await caches.open(VERSION);
  const names = (await caches.keys()).filter((k) => k.startsWith('m-studio-') && k !== VERSION);
  const older = await Promise.all(names.map((k) => caches.open(k)));
  const queue = Object.entries(SHELL);
  const total = queue.length;
  let done = 0;
  let told = -1;
  const run = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [url, hash] = next;
      if (!(await cache.match(url))) await cache.put(url, (await reuse(older, url, hash)) ?? (await download(url, hash)));
      done += 1;
      const percent = Math.floor((done / total) * 100);
      if (percent !== told) {
        told = percent;
        tell({ type: 'install-progress', percent });
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: WORKERS }, run));
  } finally {
    queue.length = 0;
  }
}

async function tell(message) {
  for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage(message);
}

async function matches(bytes, hash) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.subarray(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('') === hash;
}

const pack = (bytes, from) => new Response(bytes, { headers: { 'Content-Type': from.headers.get('Content-Type') ?? '', 'Content-Length': String(bytes.byteLength) } });

async function reuse(older, url, hash) {
  for (const cache of older) {
    const hit = await cache.match(url);
    if (!hit) continue;
    const bytes = await hit.arrayBuffer();
    if (await matches(bytes, hash)) return pack(bytes, hit);
  }
  return null;
}

// Mạng đứng im quá lâu thì bỏ lần tải đó và thử lại, không chờ mãi.
async function download(url, hash) {
  for (let attempt = 1; ; attempt += 1) {
    const stop = new AbortController();
    let timer;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(), STALL_MS);
    };
    try {
      alive();
      const response = await fetch(url, { cache: 'reload', signal: stop.signal });
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      const parts = [];
      const reader = response.body.getReader();
      for (let step = await reader.read(); !step.done; step = await reader.read()) {
        alive();
        parts.push(step.value);
      }
      const bytes = await new Blob(parts).arrayBuffer();
      // Máy chủ vừa đổi bản thì có thể còn trả tệp cũ. Không trộn hai bản với nhau.
      if (!(await matches(bytes, hash))) throw new Error(`${url}: khác bản`);
      return pack(bytes, response);
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 1000 * 2 ** (attempt - 1)); });
    } finally {
      clearTimeout(timer);
    }
  }
}

self.addEventListener('message', ({ data }) => { if (data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('m-studio-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(respond(request));
});

async function respond(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
  if (!hit) return fetch(request);
  const range = request.headers.get('range');
  return range ? slice(hit, range) : hit;
}

// Thẻ video và audio xin từng khúc; bộ nhớ đệm chỉ giữ bản đầy đủ nên phải tự cắt.
async function slice(response, range) {
  const body = await response.blob();
  const [, from, to] = /bytes=(\d*)-(\d*)/.exec(range) ?? [];
  const start = from ? Number(from) : Math.max(0, body.size - Number(to));
  const end = from && to ? Math.min(Number(to), body.size - 1) : body.size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${body.size}` } });
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? '',
      'Content-Range': `bytes ${start}-${end}/${body.size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}
