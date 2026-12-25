import {createRoot} from 'react-dom/client'
import {MemoryRouter,Routes,Route} from 'react-router-dom'
import GameTable from '../src/pages/GameTable'
import {useAuthStore} from '../src/store/authStore'
import {useGameStore} from '../src/store/gameStore'
import {storeAuthSession} from '../src/utils/authSession'

const fail=e=>fetch('/fail?'+encodeURIComponent(String(e.message||e).slice(0,150)))
window.addEventListener('error',fail)
async function wait(predicate){
  for(let i=0;i<180;i++){
    if(predicate())return
    await new Promise(r=>setTimeout(r,60))
  }
  throw Error('Timed out '+String(predicate))
}
async function run(){
  const {token,user,tableId}=await (await fetch('/session')).json()
  storeAuthSession(token,user)
  useAuthStore.setState({user,token,isAuthenticated:true,authReady:true})
  createRoot(document.querySelector('#app')).render(
    <MemoryRouter initialEntries={['/'+tableId]}><Routes><Route path="/:tableId" element={<GameTable/>}/></Routes></MemoryRouter>)
  const state=()=>useGameStore.getState().gameState
  await wait(()=>state()?.players[1]?.hand.length>=5)
  if(state().players[0].hand.length || state().deck)throw Error('Unexpected hidden data')
  const deck=()=>document.querySelector('[aria-label="Draw from deck"]')
  if(!sessionStorage.revision){
    await wait(()=>deck() && !deck().disabled)
    deck().click()
    await wait(()=>state().players[1].hand.length===6)
    sessionStorage.revision=state().revision
    location.reload()
    return
  }
  if(state().players[1].hand.length!==6 || String(state().revision)!==sessionStorage.revision)throw Error('Reload mismatch')
  const card = state().players[1].hand[0]
  const selector = `[aria-label="${card.rank} of ${card.suit}"][aria-pressed]`
  await wait(() => document.querySelector(selector))
  document.querySelector(selector).click()
  await wait(() => document.querySelector(selector)?.getAttribute('aria-pressed') === 'true')
  document.querySelector('[aria-label="Discard pile"]').click()
  await wait(()=>state().currentPlayerIndex===0 && state().players[1].hand.length===5)
  await fetch('/pass')
}
run().catch(fail)
