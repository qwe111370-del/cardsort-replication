const test = require('node:test');
const assert = require('node:assert/strict');
const {cards, cardsZh, demo, crt, att1, att2} = require('../assets/materials');

for (const domain of ['E', 'B']) {
  test(domain + ' 組 50 張卡片都有不重複的台灣譯名', () => {
    const labels = cards[domain].map(card => {
      assert.ok(Object.hasOwn(cardsZh, card), card);
      const label = cardsZh[card];
      assert.equal(label, label.trim(), card);
      if (card === 'Google/Apple Pay') assert.equal(label, card);
      else assert.match(label, /\p{Script=Han}/u, card);
      return label;
    });
    assert.equal(labels.length, 50);
    assert.equal(new Set(labels).size, 50);
  });
}

test('在地化題目保留計分用原值，收入使用台幣級距代碼', () => {
  assert.deepEqual(crt[0].translations, ['5 元', '10 元', '9 元', '1 元']);
  assert.deepEqual(crt[0].options, ['5 pence', '10 pence', '9 pence', '1 pence']);
  assert.equal(att1.options[att1.translations.indexOf('沙拉')], 'Salad');
  assert.equal(att2.options[att2.translations.indexOf('三十')], '30');
  const income = demo.find(q => q.id === 'income');
  assert.equal(income.options.length, 7);
  assert.equal(income.translations.length, income.options.length);
  assert.ok(income.options.every(value => /^TWD_[0-9_A-Z]+$/.test(value)));
});
