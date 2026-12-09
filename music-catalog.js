// Roco Kingdom Vinyl Archive Catalog — 洛克王国经典场景 BGM
// 音频文件位于 web/assets/music/roco/，来源：洛克王国原声带（网易云音乐）。
// 当 `src` 为 null 时，播放器会退回内置 Web Audio Rhodes / 八音盒合成循环。

export const VINYL_ALBUMS = [
  {
    id: 'castle-afternoon',
    title: '王国城堡 · 旧日午后',
    artist: '洛克王国原声',
    year: '2010',
    rpm: '33⅓ RPM',
    accent: '#e2a344',
    ambient: 'rgba(232, 184, 102, 0.22)',
    note: '阳光穿过王国城堡的拱形木窗，旧日的小洛克们正沿着红毯跑向大厅。',
    cover: './assets/music/covers/cover_afternoon.webp',
    tracks: [
      { no: '01', title: '王国城堡（旧版）', artist: '洛克王国原声', duration: '2:16', durationSec: 136, src: './assets/music/roco/castle_old.mp3' },
      { no: '02', title: '城堡大厅', artist: '洛克王国原声', duration: '0:30', durationSec: 30, src: './assets/music/roco/castle_hall.mp3' },
      { no: '03', title: '王国城堡（旧版 2）', artist: '洛克王国原声', duration: '0:50', durationSec: 50, src: './assets/music/roco/castle_old2.mp3' },
    ],
  },
  {
    id: 'academy-sunset',
    title: '魔法学院 · 放课夕阳',
    artist: '洛克王国原声',
    year: '2010',
    rpm: '33⅓ RPM',
    accent: '#d9623e',
    ambient: 'rgba(224, 118, 82, 0.22)',
    note: '琥珀色晚霞染暖魔法学院的长廊，放学钟声里藏着彼得大道的微风。',
    cover: './assets/music/covers/cover_sunset.webp',
    tracks: [
      { no: '01', title: '魔法学院（旧版）', artist: '洛克王国原声', duration: '2:18', durationSec: 138, src: './assets/music/roco/academy_old.mp3' },
      { no: '02', title: '魔法学院', artist: '洛克王国原声', duration: '0:34', durationSec: 34, src: './assets/music/roco/academy.mp3' },
      { no: '03', title: '体育场（家园）', artist: '洛克王国原声', duration: '0:32', durationSec: 32, src: './assets/music/roco/stadium_home.mp3' },
      { no: '04', title: '阳光倾洒商店街', artist: '洛克王国', duration: '3:50', durationSec: 230, src: './assets/music/roco/shop_street_day.mp3' },
    ],
  },
  {
    id: 'sky-gate-night',
    title: '天空游乐园 · 圣湖夜曲',
    artist: '洛克王国原声',
    year: '2011',
    rpm: '45 RPM',
    accent: '#5478c4',
    ambient: 'rgba(104, 142, 214, 0.22)',
    note: '霓虹在天空游乐园亮起，圣湖的水光漫过漂浮宫殿的台阶。',
    cover: './assets/music/covers/cover_night.webp',
    tracks: [
      { no: '01', title: '天空游乐园（旧版）', artist: '洛克王国原声', duration: '1:32', durationSec: 92, src: './assets/music/roco/sky_park_old.mp3' },
      { no: '02', title: '圣湖（旧版）', artist: '洛克王国原声', duration: '2:10', durationSec: 130, src: './assets/music/roco/holy_lake_old.mp3' },
      { no: '03', title: '漂浮宫殿（旧版）', artist: '洛克王国原声', duration: '2:40', durationSec: 160, src: './assets/music/roco/floatpalace_old.mp3' },
    ],
  },
  {
    id: 'pet-forest-journal',
    title: '宠物园与玄玉岛手账',
    artist: '洛克王国原声',
    year: '2012',
    rpm: '33⅓ RPM',
    accent: '#5a9462',
    ambient: 'rgba(116, 174, 124, 0.22)',
    note: '翻开带草木清香的手账本，宠物园的晨露和玄玉岛的云雾都在页角停留。',
    cover: './assets/music/covers/cover_forest.webp',
    tracks: [
      { no: '01', title: '千户苗寨 · 宠物园', artist: '洛克王国原声', duration: '0:33', durationSec: 33, src: './assets/music/roco/pet_garden.mp3' },
      { no: '02', title: '玄玉岛', artist: '洛克王国原声', duration: '0:30', durationSec: 30, src: './assets/music/roco/xuanyu.mp3' },
      { no: '03', title: '画中仙', artist: '洛克王国原声', duration: '0:38', durationSec: 38, src: './assets/music/roco/painting_fairy.mp3' },
      { no: '04', title: '家园（旧版）', artist: '洛克王国原声', duration: '3:08', durationSec: 188, src: './assets/music/roco/home_old.mp3' },
    ],
  },
];
