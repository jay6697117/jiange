import { chromium } from 'playwright';
import { preview } from 'vite';

export const sizes = [[360,740],[390,844],[844,390],[1100,600],[1280,720],[1440,900]];

export async function gameBrowser(run, { dist='dist', width=1440, height=900, touch=true, video }={}) {
  const server=await preview({build:{outDir:dist},preview:{host:'127.0.0.1',port:0,open:false}});
  let browser;
  try {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,locale:'zh-CN',recordVideo:video});
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.stack ?? e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    page.on('requestfailed',r=>errors.push([r.url(),r.failure()?.errorText]));
    page.on('response',r=>{if(r.status()>=400)errors.push([r.url(),r.status()])});
    await page.addInitScript(() => {
      window.game = () => {
        const root=document.querySelector('#root');
        if(!root)return null;
        const key=Reflect.ownKeys(root).find(k=>String(k).startsWith('__reactContainer'));
        if(!key)return null;
        const fibers=[root[key].stateNode.current];
        while(fibers.length){
          const f=fibers.pop();
          if(f.memoizedProps?.stateRef?.current) return f.memoizedProps.stateRef.current;
          for(let h=f.memoizedState;h;h=h.next) if(h.memoizedState?.current?.kongming) return h.memoizedState.current;
          if(f.sibling) fibers.push(f.sibling);
          if(f.child) fibers.push(f.child);
        }
        return null;
      };
    });
    const url=server.resolvedUrls.local[0];
    await run({page,url,errors,context});
    await context.close();
  } finally {
    await browser?.close();
    await server.close();
  }
}

export function readControls(){
  return [...document.querySelectorAll('button:not([hidden]),[role="button"]')].filter(b=>b.getClientRects().length>0&&!b.closest('[inert]')).map(b=>{
    const rect=b.getBoundingClientRect();
    const target=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    return {name:b.getAttribute('aria-label')||b.title||b.innerText, x:rect.x,y:rect.y,w:rect.width,h:rect.height,
      hit:b.contains(target),disabled:b.disabled,clipped:rect.x<-.1||rect.y<-.1||rect.right>innerWidth+.1||rect.bottom>innerHeight+.1};
  });
}
