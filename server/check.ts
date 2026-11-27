// 서버 판정 자체 점검. 실행: npm run check
import assert from 'node:assert';
import { nextPrice } from '../src/growth';
import { PLAZA, RECYCLE_SPOTS, isWater } from '../src/map/lakeMap';
import { ecoOf, generateSlots, slotsKey } from '../src/state/slots';
import { World, newAccount, readAccount } from './world';

const slots = generateSlots(5000);
assert.equal(slotsKey(slots), slotsKey(generateSlots(5000)), '호수는 언제 만들어도 같아야 한다');
const w = new World(slots, () => 0.99), a = newAccount('가나', 'hatFrog');
w.accounts.set(a.name, a);
let now = 1e6;
const s = w.open(a, now), bag = () => a.recycle.bag.reduce((t, n) => t + n, 0), layers = () => slots.layers.reduce((t, n) => t + n, 0);

// 사거리 안의 물 가운데 건질 것이 있는 자리
let spot = -1;
for (let i = 0; i < slots.n && spot < 0; i++) if (slots.grade[i] === 0 && Math.hypot(slots.x[i] - a.x, slots.y[i] - a.y) < 400 && isWater(slots.x[i], slots.y[i])) spot = i;
assert(spot >= 0);
a.levels.reach = 9;
const x = slots.x[spot], y = slots.y[spot], before = layers();
assert.equal(w.cast(s, 'a', y, now), null, '숫자가 아니면 던질 수 없다');
assert.equal(w.cast(s, PLAZA.x, PLAZA.y, now), null, '땅에는 던질 수 없다');
const h = w.cast(s, x, y, now);
assert(h && bag() > 0 && bag() <= 12);
assert.equal(before - layers(), bag(), '호수에서 줄어든 만큼 봉투에 담긴다');
assert.equal(w.left, layers(), '남은 양을 따로 세는 것이 맞아야 한다');
assert.equal(w.cast(s, x, y, now + 500), null, '쿨다운 안에는 던질 수 없다');
a.levels.reach = 0;
for (let i = 0; i < slots.n; i++) if (Math.hypot(slots.x[i] - a.x, slots.y[i] - a.y) > 900) { assert.equal(w.cast(s, slots.x[i], slots.y[i], now + 9e5), null, '사거리 밖에는 던질 수 없다'); break; }

// 걷기: 한 번에 멀리 뛸 수 없다
assert(!w.move(s, a.x + 3000, a.y, 1, now + 100)); assert(!w.move(s, NaN, 0, 1, now));
assert(w.move(s, a.x + 5, a.y, -1, now + 100));

// 분리수거: 수거장 가까이에서만, 가진 만큼만
const mine = [...a.recycle.bag];
assert(!w.dump(s, mine), '수거장이 아니면 비울 수 없다'); assert.equal(a.recycle.earned, 0);
a.x = RECYCLE_SPOTS[0].x; a.y = RECYCLE_SPOTS[0].y + 20;
const worth = mine.reduce((t, n, k) => t + n * ecoOf(k), 0);
assert(!w.dump(s, mine.map((n) => n + 1)), '가진 것보다 많으면 어긋난 것이다');
assert.equal(a.recycle.earned, worth); assert.equal(bag(), 0);
assert(!w.dump(s, [-5])); assert(!w.dump(s, [0.5])); assert(!w.dump(s, 'x')); assert.equal(a.recycle.earned, worth);

// 키우기: 에코가 있을 때만, 취소하면 그대로
assert(!w.buy(s, '__proto__', now)); assert(!w.buy(s, 'power', now));
a.extraEco = 1000;
const had = w.eco(a), price = nextPrice(a.levels, 'bag')!;
assert(w.buy(s, 'bag', now)); assert.equal(w.eco(a), had - price);
assert(w.undo(s, now + 1000)); assert.equal(w.eco(a), had); assert(!w.undo(s, now + 1000), '두 번 취소할 수 없다');
assert(w.buy(s, 'bag', now)); assert(w.refund(s)); assert.equal(a.levels.bag, 0); assert(Math.abs(w.eco(a) - (had - price * 0.1)) < 1e-9);

// 로봇: 나를 수 있는 몫까지만
a.recycle.bag[0] = 50;
assert(!w.robot(s, [10], now), '로봇이 없으면 나를 수 없다'); assert.equal(a.recycle.bag[0], 50);
a.levels.robot = 1; s.robotAt = now; s.robotSaved = 0;
assert(w.robot(s, [4], now + 5000)); assert(!w.robot(s, [40], now + 5000)); assert.equal(a.recycle.bag[0], 46);

assert(!w.hat(s, 'constructor')); assert(w.hat(s, 'hatCrab'));
w.seen(s, ['first', 'first', 3, 'x'.repeat(50)], 'no'); assert.deepEqual(a.record.badges, ['first']); assert.deepEqual(a.record.seen, []);

// 저장했다 읽기
const back = readAccount(JSON.parse(JSON.stringify(a)));
assert.deepEqual(back, a);

// 마무리: 95% 를 넘으면 남은 것이 사라지고, 한 번만 일어난다
assert(!w.finish());
slots.layers.fill(0); slots.layers[0] = 1; w.left = 1;
assert(w.finish()); assert.equal(layers(), 0); assert.equal(w.purity, 1); assert(!w.finish());
console.log('서버 점검 통과');
