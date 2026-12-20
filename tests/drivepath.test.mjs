import test from 'node:test';
import assert from 'node:assert/strict';
import { driveFolders, driveFileName, parkDay } from '../app/lib/drivepath.mjs';

test('posted videos go in year and month folders', () => {
  assert.deepEqual(driveFolders('2026-12-20'), ['2026', '12 December']);
  assert.deepEqual(driveFolders('2027-01-03'), ['2027', '01 January']);
});

test('file names start with the post day and drop the note in brackets', () => {
  assert.equal(driveFileName('2026-12-20', 'Christmas Sounds Different (hot cocoa jingle reel)', 'storage:items/10/17-Christmas-sounds-different-.mp4'),
    '2026-12-20 Christmas Sounds Different.mp4');
  assert.equal(driveFileName('2026-12-20', 'Pool: day/night?', 'https://x.com/a.MOV?token=1'), '2026-12-20 Pool day night.mov');
  assert.equal(driveFileName('2026-12-20', '', ''), '2026-12-20 Post.mp4');
});

test('the post day is in park time, not UTC', () => {
  assert.equal(parkDay(new Date('2026-12-20T05:30:00Z')), '2026-12-19');
});
