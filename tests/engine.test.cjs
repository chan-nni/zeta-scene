const assert=require('node:assert/strict');const E=require('../src/core/engine.js');
assert.equal(E.quote('처음부터 너였어.','paired'),'“처음부터 너였어.”');
assert.equal(E.quote('“처음부터 너였어.”','paired'),'“처음부터 너였어.”');
assert.equal(E.quote('그는 웃었다.','original'),'그는 웃었다.');
assert.equal(E.quote('그는 웃었다.','decor'),'그는 웃었다.');
assert.equal(E.redact('민지야','민지'),'○○야');
const cards=[{quote:'다정하게 우산을 챙겨 따뜻하게 와.',tags:'추리'},{quote:'괜찮아? 따뜻하게 입어.'}];
assert.deepEqual(E.taste(cards), [{
  label: '다정', count: 2, words: ['다정','챙겨','우산','따뜻','괜찮'],
}]);
assert.deepEqual(E.taste([{quote:'다정, 다정, 다정'}]), [{label:'다정',count:1,words:['다정']}]);
assert.deepEqual(E.taste([{quote:'',tags:'추리'}]), []);
assert.deepEqual(E.sizes['9:16'],[1080,1920]);
console.log('PASS: 9 assertions');
