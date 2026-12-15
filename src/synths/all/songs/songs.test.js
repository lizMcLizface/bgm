import {describe,expect,it} from 'vitest';
import {SONGS} from './index';
import {SCENES} from '../../../app/scenes';
import {RACK_PARAMS} from '../../effects/params';
import {UNITS} from '../../effects/order';
import {stripDefaults} from '../mixerAudio';
import {degreeToMidi} from '../../../seq/harmony';
import {faderAt} from './compose';

const ROLES=['lead','counter','rhythm','pad','bass','perc'];// host.js's SEQUENCERS (importing it starts an audio context)
const validRack=values=>Object.entries(values).every(([key,value])=>{const spec=RACK_PARAMS.BY_KEY[key];return spec&&value>=spec.min&&value<=spec.max;});

describe.each(SONGS.map(s=>[s.name,s]))('%s',(_,song)=>{
 const project=song.build();
 it('lasts about four minutes, its sections back to back',()=>{
  const seconds=project.bars*4*60/song.bpm;
  expect(seconds).toBeGreaterThan(225);expect(seconds).toBeLessThan(270);
  project.progressions.forEach((p,i,all)=>{expect(p.startBar).toBe(i?all[i-1].startBar+all[i-1].bars:0);expect(typeof p.name).toBe('string');});
  expect(project.progressions.at(-1).startBar+project.progressions.at(-1).bars).toBe(project.bars);
 });
 it('fills the six sequencers in the setup file format',()=>{
  const steps=project.bars*project.stepsPerBar;
  expect(Object.keys(project.patterns).sort()).toEqual([...ROLES].sort());
  for(const [role,pattern] of Object.entries(project.patterns)){
   expect(pattern.steps).toHaveLength(steps);expect(pattern.length).toBe(steps);
   const filled=pattern.steps.filter(Boolean);expect(filled.length).toBeGreaterThan(project.bars/4);
   for(const s of filled){
    if(role==='perc'){expect(s.hits.every(h=>Number.isInteger(h.drum)&&h.velocity>0&&h.velocity<=1)).toBe(true);continue;}
    expect(s.vel).toBeGreaterThan(0);expect(s.vel).toBeLessThanOrEqual(1);
    expect(s.n.every(n=>Number.isInteger(n.d)&&Math.abs(n.a)<=1)).toBe(true);
    if(s.len!==undefined)expect(Number.isInteger(s.len)&&s.len>=1).toBe(true);
   }
  }
  expect(project.chords.every(c=>c.bar<project.bars)).toBe(true);
 });
 it('keeps the bass low and the lead above middle C',()=>{
  const range=role=>{const ms=project.patterns[role].steps.filter(Boolean).flatMap(s=>s.n.map(n=>degreeToMidi(project.key,n)));return [Math.min(...ms),Math.max(...ms)];};
  const [bassLo,bassHi]=range('bass'),[leadLo,leadHi]=range('lead');
  expect(bassLo).toBeGreaterThanOrEqual(33);expect(bassHi).toBeLessThanOrEqual(64);
  expect(leadLo).toBeGreaterThanOrEqual(60);expect(leadHi).toBeLessThanOrEqual(88);
 });
 it('names a scene, mixer controls and rack settings the page knows',()=>{
  expect(SCENES.some(s=>s.name===song.scene)).toBe(true);
  expect(Object.keys(song.sounds).sort()).toEqual([...ROLES].sort());
  for(const space of Object.values(song.space??{}))expect(validRack(space)).toBe(true);
  for(const {units,values} of Object.values(song.racks??{})){expect(units.every(u=>UNITS.includes(u))).toBe(true);expect(validRack(values)).toBe(true);}
  for(const strip of Object.values(song.mix))for(const [key,value] of Object.entries(strip)){expect(key in stripDefaults()).toBe(true);expect(value).toBeGreaterThanOrEqual(0);expect(value).toBeLessThanOrEqual(1);}
 });
});

it('places the mixer fader for a level in dB',()=>{
 expect(faderAt(0)).toBe(.75);expect(faderAt(10)).toBe(1);expect(faderAt(-60)).toBe(0);expect(faderAt(1.8)).toBe(.795);
});
