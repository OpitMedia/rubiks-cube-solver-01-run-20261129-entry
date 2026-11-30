import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const faces = 'URFDLB';
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const turns = range(18);
const face = turns.map(m => Math.floor(m / 3));
const inverse = (m: number) => m + 2 - 2 * (m % 3);
const phaseTwo = turns.filter(m => face[m] % 3 === 0 || m % 3 === 1);
const nextTurns = [...range(6), 6].map(last => turns.filter(m => face[m] !== last && face[m] !== last - 3 || last === 6));
const nextTwo = nextTurns.map(list => list.filter(m => phaseTwo.includes(m)));

// Each position is listed in the orientation convention used by URFDLB.
const corners = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const edges = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
const solved = [...faces].map(f => f.repeat(9)).join('');
type Cube = [number[], number[]];

function decode(stickers: string): Cube {
  const read = (positions: number[][]) => {
    const size = positions[0].length;
    const names = positions.map(p => p.map(i => solved[i]).join(''));
    return positions.map(p => {
      const colors = p.map(i => stickers[i]);
      for (let twist = 0; twist < size; twist++) {
        const piece = names.indexOf(colors.join(''));
        if (piece >= 0) return piece * size + twist;
        colors.push(colors.shift()!);
      }
      throw Error('Invalid cubie');
    });
  };
  return [read(corners), read(edges)];
}

const emptyCube = (): Cube => [new Array(8).fill(0),new Array(12).fill(0)];
function multiply(a: Cube, b: Cube, out = emptyCube()): Cube {
  for (let i = 0; i < 8; i++) {
    const v = b[0][i], w = a[0][Math.floor(v/3)];
    out[0][i] = w - w%3 + (w+v)%3;
  }
  for (let i = 0; i < 12; i++) {
    const v = b[1][i], w = a[1][v>>1];
    out[1][i] = w ^ (v&1);
  }
  return out;
}

function invert(cube: Cube): Cube {
  return [3, 2].map((size, k) => {
    const out = new Array(cube[k].length);
    cube[k].forEach((v, i) => { out[Math.floor(v / size)] = i * size + (size - v % size) % size; });
    return out;
  }) as Cube;
}

// A cyclic rotation of the x, y, z axes, indexed by original sticker.
const unpack = (s: string) => [...s].map(c => c.charCodeAt(0)-48);
const rotation = unpack('A@?>=<;:9DGJCFIBEH258147036TUVWXYZ[\\c`]da^eb_MPSLORKNQ');
const rotateFace = [...faces].map((_,i) => Math.floor(rotation[9*i+4]/9));
const unrotateFace = rotateFace.map((_, f) => rotateFace.indexOf(f));
function rotate(stickers: string) {
  const out = new Array(54);
  rotation.forEach((j, i) => { out[j] = faces[rotateFace[faces.indexOf(stickers[i])]]; });
  return out.join('');
}
// Clockwise turns in URFDLB order. Each entry packs the source and orientation.
const moveCube = [
  ['9036<?BE','60248:<>@BDF'], ['>361F?B;','@246F:<>8BD0'],
  ['4A692=BE','0C468A<>3;DF'], ['0369?BE<','0246:<>8@BDF'],
  ['07D9<5@E','02D68:B>@4<F'], ['03:G<?8C','024G8:<E@B7?'],
].flatMap(turn => {
  const quarter = turn.map(unpack) as Cube;
  const half = multiply(quarter, quarter);
  return [quarter, half, multiply(half, quarter)];
});

const masks = range(4096).filter(mask => {
  let count = 0;
  for (let bits = mask; bits; bits &= bits - 1) count++;
  return count === 4;
}).reverse();
const maskRank = new Uint16Array(4096);
masks.forEach((mask, rank) => { maskRank[mask] = rank; });
const maskOf = (e: number[]) => e.reduce((mask,v,i) => mask | ((v >= 16 ? 1 : 0) << i), 0);
function orientation(cubies: number[], base: number) {
  let result = 0;
  for (let i = 0; i < cubies.length - 1; i++) result = base * result + cubies[i] % base;
  return result;
}
function orientations(code: number, base: number, size: number) {
  const out = new Array(size);
  let sum = 0;
  for (let i = size - 2; i >= 0; i--) {
    out[i] = code % base;
    sum += out[i];
    code = Math.floor(code / base);
  }
  out[size-1] = (base - sum % base) % base;
  return out;
}
function rankPermutation(p: number[], start = 0, end = p.length) {
  let rank = 0;
  for (let i = start; i < end; i++) {
    let digit = 0;
    for (let j = i+1; j < end; j++) if (p[j] < p[i]) digit++;
    rank = rank * (end - i) + digit;
  }
  return rank;
}
function permutation(rank: number, size: number) {
  const digits = new Array(size);
  for (let i = size-1; i >= 0; i--) {
    digits[i] = rank % (size-i);
    rank = Math.floor(rank/(size-i));
  }
  const pool = range(size);
  return digits.map(d => pool.splice(d, 1)[0]);
}

function transitions(size: number, moves: number[], successor: (i: number) => (m: number) => number) {
  const table = new Uint16Array(size * moves.length);
  for (let i = 0; i < size; i++) {
    const step = successor(i);
    for (let j = 0; j < moves.length; j++) table[i*moves.length+j] = step(moves[j]);
  }
  return table;
}
function orientMoves(k: number, base: number, size: number) {
  return transitions(base ** (size-1), turns, i => {
    const state = orientations(i, base, size);
    return m => orientation(moveCube[m][k].map(v => state[Math.floor(v/base)] + v), base);
  });
}
function permMoves(k: number, base: number, start: number, size: number, count: number) {
  return transitions(count, phaseTwo, i => {
    const state = permutation(i, size);
    return m => rankPermutation(moveCube[m][k].slice(start,start+size).map(v => state[Math.floor(v/base)-start]));
  });
}
const twist = orientMoves(0,3,8), flip = orientMoves(1,2,12);
const slice = transitions(495, turns, i => m =>
  maskRank[moveCube[m][1].reduce((mask,v,j) => mask | (((masks[i] >> (v>>1)) & 1) << j), 0)]);
const cp = permMoves(0,3,0,8,40320), ep = permMoves(1,2,0,8,40320), sp = permMoves(1,2,8,4,24);

function distances(first: Uint16Array, second: Uint16Array, width: number) {
  const stride = second.length / width;
  const dist = new Uint8Array(first.length / width * stride).fill(255);
  const queue = new Uint32Array(dist.length);
  let end = 1;
  dist[0] = 0;
  for (let i = 0; i < end; i++) {
    const id = queue[i];
    const a = Math.floor(id / stride) * width;
    const b = (id % stride) * width;
    const depth = dist[id] + 1;
    for (let j = 0; j < width; j++) {
      const next = first[a+j]*stride + second[b+j];
      if (dist[next] === 255) {
        dist[next] = depth;
        queue[end++] = next;
      }
    }
  }
  return dist;
}
// Position maps for the eight signed axis flips, then the same with x/z swapped.
const maps = [
  '012345670123456789ab','103254762103654798ba','456701234567012389ab','547610326547210398ba',
  '3210765403214765ba98','2301674523016745ab89','7654321047650321ba98','6745230167452301ab89',
  '03214765103254768ba9','12305674123056749ab8','47650321547610328ba9','56741230567412309ab8',
  '3012745630127456b89a','2103654732107654a98b','7456301274563012b89a','6547210376543210a98b',
].map(row => [...row].map(c => parseInt(c,16)));

function symmetryPruning(depthLimit: number) {
  const transform = (base: number,size: number) => maps.map((map,k) =>
    Uint16Array.from(range(base**(size-1)), code => {
      const values = orientations(code,base,size), dest = values.slice();
      const mirror = base === 3 && ('0110100110010110'[k] === '1');
      values.forEach((v,i) => { dest[map[i+(base===2?8:0)]] = mirror ? (3-v)%3 : v; });
      return orientation(dest,base);
    }));
  const twists = transform(3,8), flips = transform(2,12);
  const slices = maps.map((map,k) => masks.map(mask => {
    let moved = 0, delta = 0;
    for (let i = 0; i < 12; i++) {
      const tagged = (mask>>i)&1, j = map[i+8];
      moved |= tagged<<j;
      if ((k&8) && j<11) delta |= (+(i>=8)^tagged) << (10-j);
    }
    return (maskRank[moved]<<11) | delta;
  }));
  const orbit = new Int32Array(495*2048).fill(-1);
  const reps: number[] = [];
  const stabilizers: Uint16Array[] = [];
  const groups = new Map<number,Uint16Array>();
  for (let raw = 0; raw < orbit.length; raw++) {
    if (orbit[raw] >= 0) continue;
    const offset = reps.length*16;
    reps.push(raw);
    let mask = 0;
    for (let k = 0; k < 16; k++) {
      const member = slices[k][raw>>11] ^ flips[k][raw&2047];
      if (member === raw) mask |= 1<<k;
      const inv = (k&8) ? (k&10)|((k&1)<<2)|((k&4)>>2) : k;
      if (orbit[member] < 0) orbit[member] = offset+inv;
    }
    let canonical = groups.get(mask);
    if (!canonical) {
      canonical = Uint16Array.from(range(2187), t => {
        let min = t;
        for (let k = 1; k < 16; k++) if (mask & (1<<k)) min = Math.min(min,twists[k][t]);
        return min;
      });
      groups.set(mask, canonical);
    }
    stabilizers.push(canonical);
  }
  const moves = new Int32Array(reps.length*18);
  reps.forEach((r,i) => {
    for (let m = 0; m < 18; m++)
      moves[i*18+m] = orbit[(slice[(r>>11)*18+m]<<11) | flip[(r&2047)*18+m]];
  });
  function index(encoded: number,t: number) {
    const dest = encoded>>4;
    return dest*2187+stabilizers[dest][twists[encoded&15][t]];
  }
  // Two exact distances per byte. Zero denotes an unvisited coordinate.
  const table = new Uint8Array((reps.length*2187+1)>>1);
  table[0] = 1;
  let queue = new Uint32Array(65536), read = 0, end = 1;
  for (let depth = 1; depth <= depthLimit; depth++) {
    const layerEnd = end;
    for (; read < layerEnd; read++) {
      const id = queue[read], i = Math.floor(id/2187), t = id%2187;
      for (let m = 0; m < 18; m++) {
        const j = index(moves[i*18+m],twist[t*18+m]);
        const slot = j>>1, shift = (j&1)<<2;
        if ((table[slot]>>shift)&15) continue;
        table[slot] |= (depth+1)<<shift;
        if (depth === depthLimit) continue;
        if (end === queue.length) {
          const larger = new Uint32Array(queue.length*2);
          larger.set(queue);
          queue = larger;
        }
        queue[end++] = j;
      }
    }
  }
  return (t: number,f: number,s: number) => {
    const j = index(orbit[s*2048+f], t);
    const code = (table[j>>1]>>((j&1)<<2)) & 15;
    return code ? code-1 : depthLimit+1;
  };
}
const phaseBound = symmetryPruning(8);
const cs = distances(cp,sp,10), es = distances(ep,sp,10);
const suffixBound = (c: number,e: number,s: number) => Math.max(cs[c*24+s],es[e*24+s]);
const indexTwo = turns.map(m => phaseTwo.indexOf(m));

function simplify(moves: number[]) {
  const out: number[] = [];
  for (const move of moves) {
    let i = out.length-1;
    while (i >= 0 && face[out[i]] === (face[move]+3)%6) i--;
    if (i >= 0 && face[out[i]] === face[move]) {
      const power = (out[i]%3 + move%3 + 2)%4;
      if (power) out[i] = 3*face[move]+power-1;
      else out.splice(i,1);
    } else out.push(move);
  }
  return out;
}

// Give every cube a fallback and a first improvement pass before spending
// the remaining shared work on the cubes with longer solutions.
let batchWork = 72_000_000;

// When the remaining prefix equals the exact subgroup distance, only
// descending moves can work. Shallow coordinates recur across all cubes.
const descentKeys = new Uint32Array(1<<18);
const descentMasks = new Uint32Array(1<<18);
const permitted = nextTurns.map(moves => moves.reduce((bits,m) => bits | 1<<m,0));
const subgroupTurns = phaseTwo.reduce((bits,m) => bits | 1<<m,0);
const firstQuarters = turns.reduce((bits,m) => bits | (m%3 === 0 ? 1<<m : 0),0);

function descent(t: number,f: number,s: number,left: number) {
  const key = ((t*2048+f)*495+s)>>>0;
  const slot = (Math.imul(key ^ (key>>>16),0x2c1b3c6d) >>> 14)&0x3ffff;
  if (descentKeys[slot] === key) return descentMasks[slot];
  let bits = 0;
  t *= 18;
  f *= 18;
  s *= 18;
  for (const m of turns) {
    if (phaseBound(twist[t+m],flip[f+m],slice[s+m]) < left) bits |= 1<<m;
  }
  descentKeys[slot] = key;
  descentMasks[slot] = bits;
  return bits;
}

function prepare(stickers: string) {
  const views: Cube[] = [];
  for (let i = 0; i < 3; i++) {
    const cube = decode(stickers);
    views.push(cube, invert(cube));
    stickers = rotate(stickers);
  }
  const path = new Int8Array(32);
  const pre = new Int8Array(8);
  let best: number[] = [];
  let found = false;
  let limit = 30;
  let budget = 0;
  let preLength = 0;
  let prefixLength = 0;
  let view = 0;
  let target = 0;
  const states = range(path.length).map(emptyCube);
  const preStates = range(pre.length).map(emptyCube);
  let valid = 0;

  function suffix(c: number,e: number,s: number,left: number,depth: number,last: number): number {
    if ((c|e|s) === 0) return depth;
    if (--budget <= 0 || left === 0) return -1;
    for (const m of nextTwo[last]) {
      const j = indexTwo[m];
      const nc = cp[c*10+j], ne = ep[e*10+j], ns = sp[s*10+j];
      if (suffixBound(nc,ne,ns) >= left) continue;
      path[depth] = m;
      const end = suffix(nc,ne,ns,left-1,depth+1,face[m]);
      if (end >= 0) return end;
    }
    return -1;
  }
  function finishGroup(cube: Cube) {
    const c = rankPermutation(cube[0]);
    const e = rankPermutation(cube[1],0,8);
    const s = rankPermutation(cube[1],8);
    const upper = Math.min(18, limit-prefixLength-preLength);
    for (let n = suffixBound(c,e,s); n <= upper && budget > 0; n++) {
      const end = suffix(c,e,s,n,prefixLength,prefixLength ? face[path[prefixLength-1]] : 6);
      if (end < 0) continue;
      let answer = simplify([...path.subarray(0,end),...Array.from(pre.subarray(0,preLength)).reverse()]);
      if (answer.length <= limit) {
        const mapFace = (m: number) => {
          let f = face[m];
          for (let i = 0; i < (view>>1); i++) f = unrotateFace[f];
          return 3*f + m%3;
        };
        answer = answer.map(mapFace);
        if (view&1) answer = answer.reverse().map(inverse);
        best = answer;
        found = true;
        limit = answer.length-1;
      }
      return found && best.length <= target;
    }
    return false;
  }
  function finish() {
    for (; valid < prefixLength; valid++) multiply(states[valid],moveCube[path[valid]],states[valid+1]);
    const base = states[prefixLength];
    const first = pre[preLength-1], last = path[prefixLength-1];
    // Both quarter-turn powers at a phase boundary give the same phase-one
    // coordinate. Their difference is a half turn inside G1; try its effect
    // on the full subgroup state without traversing phase one a second time.
    for (let swapPre = 0; swapPre <= +(preLength > 0); swapPre++) {
      const left = swapPre ? multiply(moveCube[first+1],base) : base;
      if (swapPre) pre[preLength-1] = first+2;
      for (let swapPath = 0; swapPath <= +(prefixLength > 0); swapPath++) {
        const cube = swapPath ? multiply(left,moveCube[last+1]) : left;
        if (swapPath) path[prefixLength-1] = last+2;
        const done = finishGroup(cube);
        if (swapPath) path[prefixLength-1] = last;
        if (done || budget <= 0) {
          if (swapPre) pre[preLength-1] = first;
          return true;
        }
      }
      if (swapPre) pre[preLength-1] = first;
    }
    return false;
  }
  function prefix(t: number,f: number,s: number,left: number,last: number,bound: number): boolean {
    if (--budget <= 0) return true;
    if (left === 0) return finish();
    const depth = prefixLength-left;
    const remaining = left-1;
    if (left <= 5 && bound === left) {
      let choices = descent(t,f,s,left)&permitted[last];
      if (left === 1) choices &= firstQuarters & ~subgroupTurns;
      t *= 18;
      f *= 18;
      s *= 18;
      while (choices) {
        const m = 31 - Math.clz32(choices & -choices);
        choices &= choices-1;
        if (valid > depth) valid = depth;
        path[depth] = m;
        if (prefix(twist[t+m],flip[f+m],slice[s+m],remaining,face[m],remaining)) return true;
      }
      return false;
    }
    t *= 18;
    f *= 18;
    s *= 18;
    let skipFace = -1;
    for (const m of nextTurns[last]) {
      if (face[m] === skipFace) continue;
      if (left === 1 && (indexTwo[m]>=0 || m%3 !== 0)) continue;
      const tt = twist[t+m], ss = slice[s+m], ff = flip[f+m];
      const lower = phaseBound(tt,ff,ss);
      if (lower > remaining) {
        if (lower > left) skipFace = face[m];
        continue;
      }
      if (valid > depth) valid = depth;
      path[depth] = m;
      if (prefix(tt,ff,ss,remaining,face[m],lower)) return true;
    }
    return false;
  }
  function visit(cube: Cube, depth: number,last: number): boolean {
    if (--budget <= 0) return true;
    if (depth === preLength) {
      prefixLength = length-preLength;
      const s = maskRank[maskOf(cube[1])];
      const t = orientation(cube[0],3), f = orientation(cube[1],2);
      const lower = phaseBound(t,f,s);
      if (lower > prefixLength) return false;
      states[0] = cube;
      valid = 0;
      return prefix(t,f,s,prefixLength,6,lower);
    }
    for (const m of nextTurns[last]) {
      if (depth+1 === preLength && (indexTwo[m]>=0 || m%3 !== 0)) continue;
      pre[depth] = m;
      if (visit(multiply(moveCube[m],cube,preStates[depth]),depth+1,face[m])) return true;
    }
    return false;
  }
  let length = 0;
  function search(max: number, tail: number, work: number, goal: number, perView = work, min = 0, minTail = 0) {
    target = goal;
    budget = work;
    levels: for (length = min; length <= max && length <= limit; length++) {
      for (preLength = minTail; preLength <= Math.min(tail,Math.max(0,length-7)); preLength++) {
        for (view = 0; view < views.length; view++) {
          const reserve = Math.max(0,budget-perView);
          budget -= reserve;
          visit(views[view],0,6);
          budget += reserve;
          if (budget <= 0 || found && best.length <= goal) break levels;
        }
      }
    }
    batchWork -= work - Math.max(0,budget);
  }
  return {
    fallback() {
      search(12,0,150_000,30);
      if (!found) search(14,1,1_000_000,30);
      if (!found) throw Error('Search found no fallback');
      return best;
    },
    improve() {
      const work = Math.min(1_100_000,batchWork);
      if (work > 0) {
        limit = Math.min(17,best.length-1);
        search(16,3,work,17);
      }
      return best;
    },
    refine(stage: number) {
      if (batchWork <= 0) return best;
      if (stage === 0 && best.length > 18) {
        limit = Math.min(22,best.length-1);
        search(15,4,Math.min(700_000,batchWork),18,45_000);
      } else if (stage === 1 && best.length > 17) {
        limit = 17;
        search(16,4,Math.min(4_600_000,batchWork),16,580_000,12);
      } else if (stage === 2 && best.length > 17) {
        limit = 17;
        search(16,6,Math.min(3_800_000,batchWork),17,105_000,11,2);
      } else if (stage === 3 && best.length > 17) {
        limit = 17;
        search(17,6,Math.min(5_000_000,batchWork),16,230_000,13,1);
      } else if (stage === 4 && best.length === 17) {
        limit = 16;
        search(15,4,Math.min(600_000,batchWork),16,90_000,10);
      } else if (stage === 5 && best.length > 17) {
        limit = 17;
        search(17,6,Math.min(17_000_000,batchWork),17,480_000,14);
      }
      return best;
    },
  };
}

// The official process driver supplies its mounts as paths instead.
const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const jobs = readdirSync(input).sort().map(id => [id, prepare(readFileSync(`${input}/${id}/cube.txt`,'utf8').trim())] as const);
function write(id: string, result: number[]) {
  mkdirSync(`${output}/${id}`, { recursive: true });
  writeFileSync(`${output}/${id}/solution.txt`, result.map(m => faces[face[m]]+['','2',"'"][m%3]).join(' ')+'\n');
}
for (const [id, job] of jobs) write(id, job.fallback());
const ranked = jobs.map(([id,job]) => {
  const result = job.improve();
  write(id,result);
  return { id, job, length: result.length };
});
ranked.sort((a,b) => b.length-a.length);
for (const stage of [0,1,2,3,4,5]) {
  for (const item of ranked) {
    const answer = item.job.refine(stage);
    if (answer.length < item.length) write(item.id,answer);
    item.length = answer.length;
  }
  ranked.sort((a,b) => b.length-a.length);
}
