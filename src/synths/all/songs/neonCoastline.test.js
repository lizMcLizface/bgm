import {describe,expect,it} from 'vitest';
import {buildProject,parseLine,noteMidi,SECTIONS} from './neonCoastline';

describe('Neon Coastline',()=>{
 const project=buildProject();
 it('has a progression per section',()=>expect(project.progressions.map(p=>p.name)).toEqual(SECTIONS.map(s=>s.name)));
 it('writes the melody notes it is given',()=>{
  expect(noteMidi('A4')).toBe(69);expect(noteMidi('G#5')).toBe(80);
  expect(parseLine('A4:8 r:4 C5:4!')).toEqual([{at:0,midi:69,len:8,accent:false},{at:12,midi:72,len:4,accent:true}]);
  expect(()=>parseLine('A4:8 C5:4')).toThrow(/12 sixteenths/);
  expect(project.patterns.lead.steps.findIndex(Boolean)).toBe(16*16+4);// verse 1 starts on bar 16, after a quarter rest
 });
});
