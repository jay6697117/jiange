import array
import json
import math
import statistics
from pathlib import Path
from subprocess import check_output
import sys

folder = Path(sys.argv[1])
clip = str(folder / 'contact.webm')
events = json.loads((folder / 'events.json').read_text())
video_pts = json.loads(check_output([
    'ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'frame=best_effort_timestamp_time', '-of', 'json', clip
]))['frames']
video = check_output([
    'ffmpeg', '-loglevel', 'error', '-i', clip, '-an', '-vf', 'crop=16:16:2:2,scale=1:1',
    '-enc_time_base','1/1000','-fps_mode', 'passthrough', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'
])
assert len(video_pts) == len(video)
markers = [round(float(video_pts[i]['best_effort_timestamp_time'])*1000)
           for i, v in enumerate(video) if v > 180 and (i == 0 or video[i-1] < 100)]
# At 640x496 the first defender occupies (376,266)..(412,286).
# Decode its real flash independently of the recorder-only corner marker.
body = check_output([
    'ffmpeg','-loglevel','error','-i',clip,'-an','-vf','crop=36:20:376:266',
    '-enc_time_base','1/1000','-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','-'
])
assert len(body) == len(video) * 720
flashes = []
for i, frame in enumerate(video_pts):
    t = round(float(frame['best_effort_timestamp_time'])*1000)
    bright = sum(x>210 for x in body[i*720:(i+1)*720])
    if bright > 160 and (not flashes or t - flashes[-1] > 300):
        flashes.append(t)
assert len(flashes) == len(markers), (len(flashes),len(markers))
assert all(abs(a-b)<=18 for a,b in zip(markers,flashes)), [(a,b) for a,b in zip(markers,flashes) if a!=b]
samples = array.array('f', check_output([
    'ffmpeg', '-loglevel', 'error', '-copyts', '-i', clip, '-vn', '-ac', '1', '-ar', '48000',
    '-af', 'pan=mono|c0=c1,aresample=async=1:first_pts=0', '-f', 'f32le', '-'
]))
mix = array.array('f', check_output([
    'ffmpeg', '-loglevel', 'error', '-copyts', '-i', clip, '-vn', '-ac', '1', '-ar', '48000',
    '-af', 'pan=mono|c0=c0,aresample=async=1:first_pts=0', '-f', 'f32le', '-'
]))
assert len(mix) == len(samples)
levels = [max(map(abs, samples[i:i+48])) for i in range(0,len(samples),48)]
sounds = []
for t, level in enumerate(levels):
    if level > 0.008 and (not sounds or t - sounds[-1] > 300):
        sounds.append(t)
print('Defender flashes / audible onsets / expected',len(flashes),len(sounds),len(events))
report = {'markers':markers, 'videoMs':flashes, 'audioMs':sounds, 'groups':{}}
assert len(flashes) == len(sounds) == len(events), (flashes[:8],sounds[:8])
for i, row in enumerate(events):
    group = report['groups'].setdefault(row['mode'], {'skewMs':[]})
    group['skewMs'].append(sounds[i]-flashes[i])
    a, b = sounds[i]*48, (sounds[i]+80)*48
    power = sum(x*x for x in samples[a:b])
    noise = sum((x-y)**2 for x, y in zip(mix[a:b],samples[a:b]))
    assert power > .001
    if row['mode'] == 'full':
        assert noise > .001
        group.setdefault('contactToOtherDb', []).append(round(10*math.log10(power/noise),2))
for mode, group in report['groups'].items():
    if mode == 'full':
        balance = statistics.median(group['contactToOtherDb'])
        print('Median contact vs other cues (dB)',balance)
        assert balance > 0
    values = sorted(map(abs,group['skewMs']))
    group['p95AbsMs'] = values[math.ceil(len(values)*.95)-1]
    group['maxAbsMs'] = max(values)
    print(mode, len(values), 'p95',group['p95AbsMs'],'max',group['maxAbsMs'])
(folder/'measurement.json').write_text(json.dumps(report,indent=2))
frame_times = [float(v['best_effort_timestamp_time'])*1000 for v in video_pts]
traces = json.loads((folder/'frames.json').read_text())
diagnostics = {}
for name, times in [('recordedVideo',frame_times),('animation', [t[0] for t in traces])]:
    gaps = sorted(b-a for a,b in zip(times,times[1:]))
    diagnostics[name] = {'max':max(gaps), 'p95':gaps[math.ceil(.95*len(gaps))-1], 'over50':sum(i>50 for i in gaps)}
diagnostics['maxFrameToRenderMs'] = max(t[1]-t[0] for t in traces)
(folder/'diagnostics.json').write_text(json.dumps(diagnostics,indent=2))
assert all(group['p95AbsMs'] <= 50 for group in report['groups'].values())

