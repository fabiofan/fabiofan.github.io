(() => {
  'use strict';

  // Transcription of the artist's supplied biography, including its title spellings.
  const profile = [
    '旅意青年艺术家',
    '本科 佛罗伦萨国立美术学院雕塑系',
    '硕士 佛罗伦萨国立美术学院绘画系',
    '意大利（中国）教育联盟副秘书长',
    '欧盟中国国际文化艺术中心国际交流处主任',
    '佛罗伦萨国际美育研究中心主席',
    '央视艺考中国国内百强名师'
  ];
  const chronology = [
    ['2012年', '作品「蒙娜丽莎」「意大利人」参与佩鲁贾「Artistaitalia」画展，收藏于佩鲁贾外国人大学'],
    ['2012年', '作品「可口可乐」入选佛罗伦萨「FACEART」交流展'],
    ['2013年', '作品「袜子」「青花」入选佛罗伦萨「油然而生」十人联展'],
    ['2013年', '作品「像孩子一样」系列入选米兰设计周「IT IS JUST A BEGINNING」平行展'],
    ['2014年', '作品「青花」系列入选佛罗伦萨共和广场「GIUSEBE ROSSE」艺术展并获优秀华人艺术家奖'],
    ['2014年', '作品「可乐」「像孩子一样画画」系列入选「首届意中青年艺术家联展」'],
    ['2015年', '作品「找不到你」入选「技法的超越-格鲁仇联展」'],
    ['2017年', '作品「静物&瓷器」「静物&核桃」作为欧洲设计学院（IED）校方伴手礼赠与清华大学并被校方收藏'],
    ['2019年', '展览「达利的神曲版画展-致敬但丁」—北京 山水美术馆 担任策展人'],
    ['2019年', '展览「莫兰迪与我」—北京 青蛙和蟾蜍国际幼儿园 担任策展人'],
    ['2020年', '展览「百年莫迪-莫迪里阿尼国内首展」—北京 银帝美术馆 担任联合策展人'],
    ['2020年', '承办组织活动「美育让生活更美好」—清华大学美术学院'],
    ['2021年', '团队课题「你好毕加索」获清华大学社会美育研究优秀课题奖'],
    ['2025年', '作品「我抓住了一朵云，但我无法留住它」入选佛罗伦萨双年展']
  ];

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function fillBiography(target, onWall) {
    const lead = element('div', 'artist-lead');
    const title = element(onWall ? 'p' : 'h2', 'artist-heading');
    if (!onWall) title.id = 'artist-heading';
    const latin = element('span', 'artist-latin', 'Fan Wenbo');
    latin.lang = 'en';
    title.append(element('span', 'artist-chinese', '范文博'), document.createTextNode(' '), latin);
    lead.append(title);
    const bio = element('div', 'artist-profile');
    profile.forEach(line => bio.append(element('p', '', line)));
    lead.append(bio);

    const years = element('ol', 'artist-years');
    chronology.forEach(([year, entry]) => {
      const row = element('li', 'artist-year');
      row.append(element('span', 'artist-date', year), document.createTextNode(' '), element('span', '', entry));
      years.append(row);
    });
    target.append(lead, years);
  }

  const panel = document.getElementById('artist-reader');
  const opener = document.getElementById('open-artist');
  function showArtist() {
    if (panel.open) return;
    panel.showModal();
    panel.scrollTop = 0;
  }
  window.showGalleryArtist = showArtist;
  opener.addEventListener('click', showArtist);
  panel.addEventListener('close', () => opener.focus({preventScroll: true}));
  fillBiography(document.getElementById('artist-transcript'), false);

  window.buildGalleryArtist = function (plane) {
    // The panel shares the west entrance wall's orientation, just under its clerestory.
    const panel = plane({className: 'artist-wall', x: -249.55, y: 170, z: -261, ry: 90,
      w: 267, h: 135, pixels: 7});
    fillBiography(panel, true);
  };
})();
