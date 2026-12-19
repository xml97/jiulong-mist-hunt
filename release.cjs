// Run after testing the standalone game: node release.cjs path/to/game.html "本次更新说明"
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path')
const file=process.argv[2]&&path.resolve(process.argv[2]),note=process.argv.slice(3).join(' ').trim()
process.chdir(__dirname)
const git=(...args)=>cp.execFileSync('git',args,{maxBuffer:40*1024*1024})
const read=(...args)=>git(...args).toString().trim()
const stamp=ms=>new Date(ms+8*3600000).toISOString().slice(0,16).replace('T',' ')
const site='https://xml97.github.io/jiulong-mist-hunt/'
const commit='https://github.com/xml97/jiulong-mist-hunt/commit/'
const sync=process.argv[2]==='--sync'
if(!sync&&(!file||!note||/[|\r\n]/.test(note)))throw Error('请提供已测试的 HTML 文件和单行中文更新说明')
if(read('status','--porcelain','--','index.html','versions','README.md'))throw Error('请先检查已有的未提交修改')
const game='https://jiulong-night-xml97.pages.dev/'
const home=fs.readFileSync('index.html','utf8')
if(home.length>2000||!home.includes("location.replace('"+game+"')")||!home.includes('0;url='+game))throw Error('固定入口异常，停止发布')
if(!sync){
 if(read('branch','--show-current')!=='main'||read('status','--porcelain'))throw Error('请检查分支和未提交的修改')
 const head=read('rev-parse','HEAD')
 git('pull','--ff-only','origin','main')
 if(head!==read('rev-parse','HEAD'))throw Error('已同步远端，请重新运行')
}
const revisions=new Map()
let entry
for(const line of read('log','--format=%H %ct','--name-only','--','versions').split(/\r?\n/)){
 if(/^[a-f0-9]{40} /.test(line))entry=line.split(' ')
 if(line.startsWith('versions/')&&!revisions.has(line))revisions.set(line,entry)
}
const history=read('ls-files','versions/v*.html').split(/\r?\n/).sort((a,b)=>Number(a.slice(10,-5))-Number(b.slice(10,-5))).map((file,i)=>{
 if(file!=='versions/v'+(i+1)+'.html'||!revisions.has(file))throw Error('归档不连续 '+file)
 return revisions.get(file)
})
function publish(html){
 const cwd=path.resolve(__dirname,'../cn43'),target=path.join(cwd,'public/index.html')
 const cli=path.resolve(__dirname,'../relay40/node_modules/wrangler/bin/wrangler.js')
 if(!fs.existsSync(cli)||!fs.existsSync(path.join(cwd,'public/_worker.js')))throw Error('请在配置好 Pages 的项目中发布')
 const previous=fs.readFileSync(target)
 fs.writeFileSync(target,html)
 try{cp.execFileSync(process.execPath,[cli,'pages','deploy','public','--project-name','jiulong-night-xml97','--branch','main'],{cwd,stdio:'inherit'})}
 catch(e){fs.writeFileSync(target,previous);throw e}
 const actual=cp.execFileSync('curl.exe',['-fsSL','--retry','2','--max-time','90',game+'?build='+Date.now()],{maxBuffer:40*1024*1024})
 if(!actual.equals(Buffer.from(html)))throw Error('正式网址内容尚未同步，请核对后重试')
}
let md=fs.readFileSync('README.md','utf8').replaceAll('\r','')
const rows=[...md.matchAll(/^\| v(\d+) \| ([^|]+?) \| (.+?) \| .*$/gm)]
const names=rows.map((r,i)=>{
 if(+r[1]!==i+1)throw Error('版本编号不连续')
 return r[3].replace('（最新版）','')
})
function row(n,time,summary,hash){
 const link=hash?' | [提交]('+commit+hash+')':' | [历史](https://github.com/xml97/jiulong-mist-hunt/commits/main/versions)'
 return '| v'+n+' | '+time+' | '+summary+' | [直接游玩]('+(hash?site+'versions/v'+n+'.html':game)+')'+link+' |'
}
if(sync&&names.length+1===history.length&&note&&!/[|\r\n]/.test(note))names.push(note)
if(names.length!==history.length)throw Error('历史版本与说明数量不符，请核对')
const changes=[],table=[]
for(const [i,[sha,time]] of history.entries()){
 const name='versions/v'+(i+1)+'.html'
 if(fs.existsSync(name)){
  if(read('rev-parse','HEAD:'+name)!==read('rev-parse',sha+':'+name))throw Error(name)
 }else throw Error(name)
 table.push(row(i+1,stamp(time*1000),names[i],sha))
}
if(!sync){
 const html=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
 if(!html.includes('九龙湖')||!html.includes('</html>')||html.includes('window.testGame='))throw Error('请选择正式游戏文件')
 if(html===fs.readFileSync('versions/v'+history.length+'.html','utf8').replaceAll('\r\n','\n'))throw Error('游戏文件未变化，不重复发布')
 const n=table.length+1,version='versions/v'+n+'.html'
 const data=html.match(/<script type="application\/json" id="releaseData">([^<]+)<\/script>/)
 const latest=data&&JSON.parse(data[1])[0]
 if(latest?.version!==n||latest.changes.join('；')!==note)throw Error('游戏内版本号或更新说明与发布内容不一致，请修改 src/releases.json 并重新构建')
 publish(html)
 fs.writeFileSync(version,html,{flag:'wx'})

 changes.push(version)
 table.push(row(n,stamp(Date.now()),note))
}
md=md.slice(0,rows[0].index)+table.join('\n')+md.slice(rows.at(-1).index+rows.at(-1)[0].length)
if(!md.includes('<!-- latest -->'))md=md.replace('## 中文介绍','<!-- latest -->\n<!-- end -->\n\n## 中文介绍')
md=md.replace(/<!-- latest -->[\s\S]*?<!-- end -->/,'<!-- latest -->\n**最新版本 v'+table.length+'** · '+(sync?names.at(-1):note)+'\n<!-- end -->')
fs.writeFileSync('README.md',md)
changes.push('README.md')
if(!sync){
 if(fs.readFileSync('index.html','utf8')!==home)throw Error('首页被改动')
 git('add','--',...changes)
 git('commit','-m','v'+table.length+' · '+note,'--',...changes)
 git('push','origin','HEAD:main')
 console.log('已推送：'+game)
}else console.log(changes)

