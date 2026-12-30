// Builds index.html from template.html and words.txt: node build.js
const fs=require('fs'),p=f=>__dirname+'/'+f,w=fs.readFileSync(p('words.txt'),'utf8').trim();
const n=w.split('\n').filter(l=>l[0]!=='#').length;
fs.writeFileSync(p('index.html'),fs.readFileSync(p('template.html'),'utf8').replace('/*WORDS*/',()=>w).replaceAll('/*COUNT*/',n.toLocaleString('en-US')));
console.log(n+' words');
