const webpack=require('webpack'), path=require('path'), fs=require('fs')
const {spawn}=require('child_process')
const out=path.resolve(__dirname,'../../docs/V2_Phase1/runtime/browser')
module.exports=async function run(server,session){
  const url='http://127.0.0.1:'+server.address().port
  await new Promise((resolve,reject)=>webpack({
    mode:'development',devtool:false,context:path.resolve(__dirname,'..'),
    entry:'./phase1/play.jsx',output:{path:out,filename:'test.js'},
    plugins:[new webpack.DefinePlugin({'process.env':JSON.stringify({NODE_ENV:'development',REACT_APP_API_URL:url+'/api'})})],
    resolve:{extensions:['.tsx','.ts','.jsx','.js','.json']},
    module:{rules:[
      {test:/\.[jt]sx?$/,exclude:/node_modules/,use:{loader:require.resolve('babel-loader'),
        options:{presets:[require.resolve('@babel/preset-typescript'),[require.resolve('@babel/preset-react'),{runtime:'automatic'}]]}}},
      {test:/\.(png|jpg|svg)$/,type:'asset/inline'}
    ]}
  },(err,stats)=>err||stats.hasErrors()?reject(err||Error(stats.toString({all:false,errors:true}))):resolve()))
  await new Promise((resolve,reject)=>{
    server.on('request',(req,res)=>{
      if(req.url.startsWith('/socket.io/'))return
      res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' ws://127.0.0.1:45189; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'self'")
      if(req.url==='/')return res.end('<div id="app"></div><script src="/test.js"></script>')
      if(req.url==='/test.js'){
        res.setHeader('Content-Type','application/javascript')
        return fs.createReadStream(path.join(out,'test.js')).pipe(res)
      }
      if(req.url==='/pass'){console.log('PASS Chrome GameTable draw, reload, discard and turn handoff');resolve()}
      if(req.url.startsWith('/fail')){
        reject(Error(decodeURIComponent(req.url.slice(6,206))))
      }
      if(/^\/assets\/cards\/[\w-]+\.png$/.test(req.url)){
        return fs.createReadStream(path.resolve(__dirname,'../public'+req.url)).pipe(res)
      }
      res.setHeader('Content-Type','application/json')
      res.end(JSON.stringify(req.url==='/session'?session:{balance:0}))
    })
    const profile=fs.mkdtempSync(path.join(out,'profile-'))
    const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
      process.argv.includes('--portrait') ? '--window-size=420,860' : '--window-size=1280,800',
      '--headless','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--user-data-dir='+profile,url
    ],{windowsHide:true,stdio:'ignore'})
    chrome.on('error',reject)
    process.on('exit',()=>chrome.kill())
    setTimeout(()=>reject(Error('Browser timeout')),35000).unref()
  })
}
