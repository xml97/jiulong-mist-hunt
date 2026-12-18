// Run after testing the standalone game: node release.cjs path/to/game.html "本次更新说明"
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path')
const file=process.argv[2]&&path.resolve(process.argv[2]),note=process.argv.slice(3).join(' ').trim()
process.chdir(__dirname)
const git=(...args)=>cp.execFileSync('git',args,{maxBuffer:40*1024*1024})
const read=(...args)=>git(...args).toString().trim()
const stamp=ms=>new Date(ms+8*3600000).toISOString().slice(0,16).replace('T',' ')
const site='https://xml97.github.io/jiulong-mist-hunt/'
const commit='https://github.com/xml97/jiulong-mist-hunt/commit/'
const pages=read('log','--reverse','--format=%H %ct','--','index.html').split(/\r?\n/).map(line=>line.split(' '))
const blobs=new Map(),blob=sha=>{if(!blobs.has(sha))blobs.set(sha,read('rev-parse',sha+':index.html'));return blobs.get(sha)}
const history=[]
for(const [i,entry] of pages.entries()){
 // A version revised in place (possibly several times) stays one version: skip pages superseded by a later
 // page that equals the archive kept for this version.
 const archive='versions/v'+(history.length+1)+'.html'
 if(fs.existsSync(archive)){
  const kept=read('rev-parse','HEAD:'+archive)
  if(blob(entry[0])!==kept&&pages.slice(i+1).some(e=>blob(e[0])===kept))continue
 }
 history.push(entry)
}
let md=fs.readFileSync('README.md','utf8').replaceAll('\r','')
const rows=[...md.matchAll(/^\| v(\d+) \| ([^|]+?) \| (.+?) \| .*$/gm)]
const names=rows.map((r,i)=>{
 if(+r[1]!==i+1)throw Error('版本编号不连续')
 return r[3].replace('（最新版）','')
})
function row(n,time,summary,hash){
 const link=hash?' | [提交]('+commit+hash+')':' | [历史](https://github.com/xml97/jiulong-mist-hunt/commits/main/index.html)'
 return '| v'+n+' | '+time+' | '+summary+' | [直接游玩]('+site+'versions/v'+n+'.html)'+link+' |'
}
const sync=process.argv[2]==='--sync'
if(!sync&&(!file||!note||/[|\r\n]/.test(note)))throw Error('请提供已测试的 HTML 文件和单行中文更新说明')
if(read('status','--porcelain','--','index.html','versions','README.md'))throw Error('请先检查已有的未提交修改')
if(!sync){
 if(read('branch','--show-current')!=='main')throw Error('需要在 main 分支发布')
 git('pull','--ff-only','origin','main')
 if(read('rev-parse','HEAD')!==history.at(-1)[0]&&read('log','-1','--format=%H','--','index.html')!==history.at(-1)[0])throw Error('线上游戏已更新，请同步后重试')
 if(fs.readFileSync('README.md','utf8').replaceAll('\r','')!==md)throw Error('线上说明已更新，请重新运行')
}
if(sync&&names.length+1===history.length&&note&&!/[|\r\n]/.test(note))names.push(note)
if(names.length!==history.length)throw Error('历史版本与说明数量不符，请核对')
const changes=[],table=[]
for(const [i,[sha,time]] of history.entries()){
 const name='versions/v'+(i+1)+'.html'
 if(fs.existsSync(name)){
  if(read('rev-parse','HEAD:'+name)!==read('rev-parse',sha+':index.html'))throw Error('版本文件不符：'+name)
 }else{
  if(!sync)throw Error('缺少存档 '+name)
  fs.writeFileSync(name,git('show',sha+':index.html'),{flag:'wx'});changes.push(name)
 }
 table.push(row(i+1,stamp(time*1000),names[i],sha))
}
if(!sync){
 const html=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
 if(!html.includes('九龙湖')||!html.includes('</html>')||html.includes('window.testGame='))throw Error('请选择正式游戏文件')
 if(html===fs.readFileSync('index.html','utf8').replaceAll('\r\n','\n'))throw Error('游戏文件未变化，不重复发布')
 const n=table.length+1,version='versions/v'+n+'.html'
 const data=html.match(/<script type="application\/json" id="releaseData">([^<]+)<\/script>/)
 const latest=data&&JSON.parse(data[1])[0]
 if(latest?.version!==n||latest.changes.join('；')!==note)throw Error('游戏内版本号或更新说明与发布内容不一致，请修改 src/releases.json 并重新构建')
 fs.writeFileSync(version,html,{flag:'wx'})
 fs.writeFileSync('index.html',html)
 changes.push('index.html',version)
 table.push(row(n,stamp(Date.now()),note))
}
md=md.slice(0,rows[0].index)+table.join('\n')+md.slice(rows.at(-1).index+rows.at(-1)[0].length)
if(!md.includes('<!-- latest -->'))md=md.replace('## 中文介绍','<!-- latest -->\n<!-- end -->\n\n## 中文介绍')
md=md.replace(/<!-- latest -->[\s\S]*?<!-- end -->/,'<!-- latest -->\n**最新版本 v'+table.length+'** · '+(sync?names.at(-1):note)+'\n<!-- end -->')
fs.writeFileSync('README.md',md)
changes.push('README.md')
if(!sync){
 git('add','--',...changes)
 git('commit','-m','v'+table.length+' · '+note,'--',...changes)
 git('push','origin','HEAD:main')
 console.log('已推送：'+site+'versions/v'+table.length+'.html')
}else console.log(changes)

