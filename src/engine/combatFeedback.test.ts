import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_DEFINITIONS } from './data';
import { calculateFinalDamage, nextRandom } from './math';
import { castHeroSkill, createGameState, stepSimulation } from './simulation';
import type { EnemyEntity, GameState, HeroId, InputState, SoundEvent } from './types';

const SAMPLES = 30;
const INPUT: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };

function battle(seed: number, heroId: HeroId = 'guanping') {
  const state = createGameState({ heroId, difficulty: 'standard', seed });
  const template = state.enemies[0];
  state.enemies = [];
  const tower = state.towers[0];
  state.towers = [];
  state.hero.facing = 0;
  state.hero.attackTimer = 99;
  state.hero.derived.critChance = 0;
  state.kongming.attackTimer = 99;
  const target = (x = state.hero.x + 54, y = state.hero.y, overrides: Partial<EnemyEntity> = {}) => {
    const enemy = {
      ...template,
      id: `impact_${state.enemies.length}`,
      x, y,
      homeX: x,
      homeY: y,
      hp: 6000,
      maxHp: 6000,
      baseArmor: 0,
      isWild: false,
      isBoss: false,
      magicImmune: false,
      attackTimer: 99,
      stunTimer: 30,
      speed: 0,
      dropItemId: undefined,
      wildCampId: undefined,
      ...overrides,
    };
    state.enemies.push(enemy);
    return enemy;
  };
  return { state, target, tower };
}

function audioFrame(state: GameState, seconds = 1 / 60, input = INPUT): SoundEvent[] {
  stepSimulation(state, input, seconds);
  return state.soundQueue.splice(0);
}

function contacts(sounds: SoundEvent[]) {
  return sounds.filter(event => event.type === 'contact' || event.type === 'contact_heavy');
}

test('normal and random critical contacts preserve damage, attack cadence, and movement across 30 seeds', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    for (const critical of [false, true]) {
      const { state, target } = battle(seed);
      state.timeScale = [1, 1.5, 2][seed % 3] as GameState['timeScale'];
      const enemy = target();
      const { hero } = state;
      hero.attackTimer = 0;
      hero.derived.critChance = critical ? 1 : 0;
      const { atk, critMult, attackInterval } = hero.derived;
      const damage = Math.round(atk * (critical ? critMult : 1));
      const rng = { rngState: state.rngState };
      nextRandom(rng);

      const sounds = audioFrame(state);
      const event = state.enemyDamageEvents[0];
      assert.equal(enemy.hp, enemy.maxHp - damage);
      assert.deepEqual(contacts(sounds).map(s => [s.type, s.actionId]), [
        [critical ? 'contact_heavy' : 'contact', event.actionId],
      ]);
      assert.equal(event.actualDamage, damage);
      assert.equal(event.impact, critical ? 'critical' : 'normal');
      assert.deepEqual(event.source, { kind: 'hero', id: hero.id, name: hero.name });
      assert.deepEqual([hero.attackTimer, state.hitstop, state.rngState], [attackInterval, 0, rng.rngState]);
      assert.deepEqual([hero.impactPose?.holdMs, enemy.impactPose?.holdMs], critical ? [33, 33] : [17, 17]);
      assert.deepEqual([hero.impactPose?.dx, enemy.impactPose?.dx], critical ? [-3, 6] : [-1.5, 3]);
      const oldX = hero.x;
      assert.equal(enemy.x, oldX + 54);
      audioFrame(state, 0.01, { ...INPUT, right: true });
      assert.equal(hero.x, oldX + hero.derived.moveSpeed * 0.01 * state.timeScale);
      assert.equal(hero.attackTimer, attackInterval - 0.01 * state.timeScale);
      assert.equal(hero.impactPose?.ageMs, 10);
      assert.equal(enemy.x, oldX + 54);
      assert.equal(state.rngState, rng.rngState);
      assert.ok(state.floatingTexts.some(text => text.active && text.text === (critical ? `暴击 ${damage}!` : `${damage}`)));
    }
  }
});

test('one simultaneous group action uses the heaviest contact, while each damaged target reacts', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    for (const critical of [false, true]) {
      const { state, target } = battle(seed);
      const primary = target();
      const collateral = [target(state.hero.x + 62, state.hero.y + 40), target(state.hero.x + 86, state.hero.y - 33)];
      state.hero.attackTimer = 0;
      state.hero.derived.critChance = critical ? 1 : 0;
      state.hero.derived.cleavePct = 0.6;
      const sounds = audioFrame(state);
      assert.deepEqual(contacts(sounds).map(s => s.type), [critical ? 'contact_heavy' : 'contact']);
      assert.equal(state.enemyDamageEvents.length, 3);
      assert.equal(new Set(state.enemyDamageEvents.map(e => e.actionId)).size, 1);
      assert.equal(state.enemyDamageEvents[0].actionId, contacts(sounds)[0].actionId);
      assert.ok([primary, ...collateral].every(enemy => enemy.hp < enemy.maxHp && enemy.hitFlash > 0));
      assert.equal(primary.impactPose?.holdMs, critical ? 33 : 17);
      assert.ok(collateral.every(enemy => enemy.impactPose?.holdMs === 17));
    }
  }
});

test('slow and crowded attack windows keep the first normal contact and do not delay heavy contacts', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    const { state, target } = battle(seed);
    const enemy = target();
    const q = (seconds: number) => {
      state.hero.skillCooldowns[0] = 0;
      state.hero.mp = state.hero.derived.maxMp;
      assert.equal(castHeroSkill(state, 0).ok, true);
      return contacts(audioFrame(state, seconds));
    };
    assert.deepEqual(q(0.01).map(s => s.type), ['contact']);
    assert.deepEqual(q(0.027), []);
    const ordinaryPose = enemy.impactPose;
    state.hero.derived.critChance = 1;
    state.hero.attackTimer = 0;
    assert.deepEqual(contacts(audioFrame(state, 0.013)).map(s => s.type), ['contact_heavy']);
    assert.notEqual(enemy.impactPose, ordinaryPose);
    assert.equal(enemy.impactPose?.ageMs, 0);
    assert.deepEqual(q(0.039), []);
    assert.deepEqual(q(0.001).map(s => s.type), ['contact']);
    assert.deepEqual(q(0.127).map(s => s.type), ['contact']);
    assert.equal(state.enemyDamageEvents.length, 6);
  }
});

test('full queue protects warning, settlement and contacts over secondary audio', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    const { state, target } = battle(seed);
    target();
    for (const type of ['warning', 'danger_impact', 'victory', 'boss'] as const) {
      state.soundQueue.push({ type });
    }
    for (let i = 0; i < 12; i++) state.soundQueue.push({ type: 'gold' });
    assert.equal(castHeroSkill(state, 0).ok, true);
    state.hero.attackTimer = 0;
    state.hero.derived.critChance = 1;
    const sounds = audioFrame(state);
    assert.equal(sounds.length, 16);
    assert.ok(['warning', 'danger_impact', 'victory', 'boss'].every(type => sounds.some(event => event.type === type)));
    assert.deepEqual(contacts(sounds).map(s => s.type), ['contact_heavy', 'contact']);
    assert.ok(sounds.filter(sound => sound.type === 'gold').length <= 10);
  }
});

test('fixed heavy ultimate deals one unchanged hit per magic-immune target and honors the global maximum', () => {
  assert.match(HERO_DEFINITIONS.zhaotong.skills[3].description, /一次范围重击/);
  for (let seed = 1; seed <= SAMPLES; seed++) {
    const { state, target } = battle(seed, 'zhaotong');
    const enemies = [
      target(undefined, undefined, { magicImmune: true, isBoss: seed % 2 === 0, hp: 70 }),
      target(state.hero.x, state.hero.y + 94, { magicImmune: true }),
    ];
    const rng = { rngState: state.rngState };
    if (enemies[0].isBoss) nextRandom(rng);
    const originalHealth = state.hero.hp;
    const damage = Math.round(state.hero.derived.atk * 7.2 + state.hero.derived.agi * 14);
    assert.equal(castHeroSkill(state, 3).ok, true);
    const events = state.enemyDamageEvents;
    assert.equal(events.length, 2);
    assert.equal(events[0].actionId, events[1].actionId);
    assert.deepEqual(events.map(e => [e.impact, e.actualDamage, e.killed]), [
      ['heavy', 70, true], ['heavy', damage, false],
    ]);
    assert.equal(enemies[1].hp, enemies[1].maxHp - damage);
    assert.deepEqual(enemies.map(enemy => enemy.armorShred), [10, 10]);
    assert.equal(state.hitstop, enemies[0].isBoss ? 0.065 : 0.055);
    assert.equal(state.rngState, rng.rngState);
    assert.equal(state.hero.hp, originalHealth);
    assert.ok(state.floatingTexts.some(text => text.active && text.text === `重击 ${damage}!`));
    assert.ok(!state.floatingTexts.some(text => text.active && text.text.startsWith('暴击')));
    const sounds = audioFrame(state);
    assert.deepEqual(contacts(sounds).map(s => s.type), ['contact_heavy']);
    assert.ok(sounds.some(sound => sound.type === 'ultimate'));
  }
});

test('ranged attacks sound at the first damage step, not at launch', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    const { state, target } = battle(seed, 'fazheng');
    const enemy = target(state.hero.x + 160);
    state.hero.attackTimer = 0;
    state.hero.derived.critChance = 1;
    const damage = calculateFinalDamage({
      rawDamage: Math.round(state.hero.derived.atk * state.hero.derived.critMult),
      damageType: 'physical',
      targetArmor: enemy.baseArmor - state.hero.derived.armorShred,
      targetMagicImmune: false,
    }).damage;
    const launchSounds = audioFrame(state);
    assert.deepEqual(contacts(launchSounds), []);
    assert.equal(state.enemyDamageEvents.length, 0);
    assert.equal(state.projectiles.length, 1);
    assert.ok(launchSounds.some(sound => sound.type === 'swing'));
    for (let frame = 0; frame < 30; frame++) {
      const hp = enemy.hp;
      const sounds = contacts(audioFrame(state));
      if (enemy.hp === hp) assert.deepEqual(sounds, []);
      else assert.deepEqual(sounds.map(sound => sound.type), ['contact_heavy']);
    }
    assert.equal(enemy.hp, enemy.maxHp - damage);
    assert.equal(state.enemyDamageEvents.length, 1);
    assert.equal(state.enemyDamageEvents[0].impact, 'critical');
  }
});

test('empty, zero-damage and fully immune strikes have no contact or recoil in 30 samples', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    for (const mode of ['empty', 'zero', 'immune'] as const) {
      const { state, target } = battle(seed, mode === 'immune' ? 'zhaotong' : 'guanping');
      const enemy = target(state.hero.x + (mode === 'empty' ? 400 : 42), undefined, { magicImmune: true });
      if (mode === 'zero') {
        state.hero.derived.atk = 0;
        state.hero.derived.str = 0;
      }
      assert.equal(castHeroSkill(state, mode === 'immune' ? 1 : 0).ok, true);
      if (mode === 'immune') {
        const p = state.projectiles[0];
        p.damageType = 'magic';
        p.piercesMagicImmunity = false;
      }
      const sounds = audioFrame(state);
      assert.ok(sounds.some(sound => sound.type === 'skill'));
      assert.deepEqual(contacts(sounds), []);
      assert.equal(enemy.hp, enemy.maxHp);
      assert.equal(enemy.hitFlash, 0);
      assert.equal(state.enemyDamageEvents.length, 0);
      assert.equal(enemy.impactPose, undefined);
      assert.equal(state.hero.impactPose, undefined);
      if (mode === 'immune') assert.ok(state.floatingTexts.some(text => text.active && text.text === '魔免!'));
    }
  }
});

test('tower, persistent, reflected and ally damage have attribution and no contact or local hold', () => {
  for (let seed = 1; seed <= SAMPLES; seed++) {
    for (const kind of ['tower', 'ongoing', 'reflect', 'ally'] as const) {
      const { state, target, tower } = battle(seed, kind === 'ongoing' ? 'jiangwei' : 'guanping');
      const { hero, kongming } = state;
      let enemy: EnemyEntity;
      let sourceId: string;
      if (kind === 'tower') {
        state.towers = [tower];
        tower.attackTimer = 0;
        enemy = target(tower.x + 18, tower.y - 18, seed % 2 === 0 ? { hp: 1 } : {});
        sourceId = tower.id;
      } else if (kind === 'ongoing') {
        enemy = target(hero.x + 120, hero.y);
        assert.equal(castHeroSkill(state, 0).ok, true);
        sourceId = hero.id;
      } else if (kind === 'reflect') {
        kongming.reflectPct = 0.5;
        enemy = target(kongming.x + 26, kongming.y, { atk: 50, attackTimer: 0, stunTimer: 0 });
        sourceId = 'kongming';
      } else {
        assert.equal(castHeroSkill(state, 1).ok, true);
        state.allies.length = 1;
        state.allies[0].attackTimer = 0;
        enemy = target(state.allies[0].x + 20, state.allies[0].y);
        sourceId = state.allies[0].id;
      }
      const hp = enemy.hp;
      const sounds = audioFrame(state);
      assert.deepEqual(contacts(sounds), []);
      assert.ok(enemy.hp < hp);
      assert.equal(state.enemyDamageEvents[0].actualDamage, hp - enemy.hp);
      assert.deepEqual([state.enemyDamageEvents[0].source.kind, state.enemyDamageEvents[0].source.id], [kind, sourceId]);
      assert.equal(enemy.impactPose, undefined);
      assert.equal(hero.impactPose, undefined);
      assert.equal(state.hitstop, 0);
    }
  }
});
