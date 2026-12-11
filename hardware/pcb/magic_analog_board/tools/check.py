import sys,xml.etree.ElementTree as ET
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import GROUPS,ICS
exp={}
for _,parts in GROUPS:
  for ref,_,_,_,nm,_ in parts:
    for p,n in nm.items():
      if n: exp.setdefault(n,set()).add((ref,p))
for ref,_,_,_,nm,_ in ICS:
  for p,n in nm.items():
    if n: exp.setdefault(n,set()).add((ref,p))
r=ET.parse(sys.argv[1]).getroot()
got={}
for net in r.iter('net'):
  nodes={(n.get('ref'),n.get('pin')) for n in net.iter('node') if not n.get('ref').startswith('#')}
  if nodes: got[net.get('name').lstrip('/')]=nodes
bad=0
for n,s in exp.items():
  if got.get(n)!=s: bad+=1; print('MISMATCH',n,'exp',sorted(s-got.get(n,set())),'extra',sorted(got.get(n,set())-s))
for n in got:
  if n not in exp and not n.startswith('unconnected') and not n.startswith('Net-('): print('EXTRA NET',n,got[n])
print('nets',len(exp),'bad',bad)
comps=[c.get('ref') for c in r.iter('comp')]; print('comps',len(comps))
