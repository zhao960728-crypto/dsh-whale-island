import {dayAt,rainy} from './life.js'
import {answers,favourite} from './hope.js'
import {inkReply,localReply,pickVariant,reunionLine,seasonalWhisper} from './phrasing.js'

// Each line has an actual source. Keep the selected reading with the
// memory: a later change of mood must not rewrite yesterday's sentence.
const lines={
  leaf:['新叶挨着新叶，轻得没把枝头压弯。','两片嫩叶，一片醒了，一片还在伸懒腰。','是谁把一片春天，折成了两半？'],
  bud:['一点红，安安静静地合着。','花苞把一句话含在嘴里。','花苞抿着嘴，到底藏了几层笑？'],
  bloom:['山茶开了，枝头还是那么静。','山茶把昨日的悄悄话，一瓣瓣说开了。','小小一粒红，怎么能装下这么一朵花？'],
  drop:['叶尖留了一滴水，迟迟没有放手。','有一滴水，舍不得跟着水壶走。','水珠坐在叶尖上，拿叶子当秋千吗？'],
  shade:['理好一片叶，底下还有一片小小的绿。','把挤在一起的叶子分开，给风留条路。','两片叶子凑得那么近，在说谁的事？'],
  mist:['雾把远处放轻了，窗棂倒清清楚楚。','窗外的雾，给院子盖了一层薄被。','要是雾也有口袋，远山是不是藏在里面？'],
  dusk:['天色往下沉，窗上还留着一点暖。','黄昏走得慢，在窗边多坐了一会儿。','晚霞要走了，怎么还拽着窗框不放？'],
  pane:['隔着一扇窗，远近都有了分寸。','我站在窗里，院子站在窗外。','把窗子当一页纸，风会从哪边翻？']
}
const detail={leaf:'那两片新叶',bud:'那粒花苞',bloom:'那朵山茶',drop:'叶尖的水珠',shade:'挨在一起的叶子',
  mist:'窗外的雾',dusk:'窗前的晚霞',pane:'那扇窗'}
const danceEnds=[
  '手慢慢落下来，肩膀也跟着松了。',
  '一边起，一边落。原来手腕也能带着身子转。',
  '停了半拍再伸手，好像接住了一阵风。'
]
export const reading=e=>lines[e.cue][e.form]
const firstWords=e=>reading(e).split(/[，。？]/)[0]
const motion=['手慢慢落下来的那一拍','手腕带着身子转的那一下','伸手前停的那半拍']
const place={window:'窗边',garden:'山茶旁'}
const start=e=>e.kind==='dance'?motion[e.form]:'“'+reading(e).replace(/。$/,'')+'”'
const opening=e=>{
  const words=firstWords(e)
  return words.length===reading(e).length-1?words.slice(0,5):words
}
const draftPlace=d=>d.cue==='window'?'窗前':'池边'
const gesture=['慢慢收手','转一下手腕','停半拍再伸手']
const where={window:'窗前',watch:'池边',garden:'山茶旁'}

function anotherWay(p){
  const {place,other,pause,kind}=p.rethink
  const d=p.draft
  if(!d){
    const here=detail[p.hope.source.cue]
    const again=here&&p.hope.staying?'想来想去，还是'+here+'。':'在'+where[place]+'想的几种写法，信里已经有了。'
    if(pause)return again+'先把这一页空着吧。'
    return again+(other==='watch'?'要不去池边，用手比一比？':'换到'+where[other]+'，说不定能想到别的。')
  }
  if(kind==='dance'){
    if(pause)return '又走到'+where[place]+'，脚下还是那个拍子。先不接了，等哪天脚步自己变一变。'
    return '在'+where[place]+'走来走去，还是原来的步子。到'+where[other]+'试试'+gesture[d.form]+'呢？'
  }
  const words='“'+opening(d)+'……”'
  if(pause)return words+'念到这儿，又绕回来了。就先留半句吧。'
  return words+(other==='garden'?'在窗前越想越像原来那句。凑近山茶看看呢？':
    '总在叶子上打转。退到窗前，再念一遍试试。')
}

function fragment(p,old){
  const d=p.draft
  if(d.kind==='dance'){
    const first='在'+draftPlace(d)+'想好了。念到'+old+'，就'+gesture[d.form]+'。'
    return first+(p.spark?.kind==='dance'?'想把后面也连起来试试。':'后面怎么接呢？')
  }
  const words='“'+opening(d)+'……”'
  if(p.spark?.kind==='verse')return old+'，我想好怎么接了。就从'+words+'写起。'
  return old+'，有了半句。'+words+'先留在这儿。'
}

function ending(p){
  const a=p.after
  if(!a)return ''
  const {answer,feeling,next,tried}=a
  if(feeling==='enough')return '喜欢这样。再添一句就挤了。'
  if(feeling==='relief')return answer.kind==='dance'?'手放下来，心里那根弦也松了。想坐一会儿。':
    '惦记了这么久，写下来倒轻了。先把笔搁下。'
  if(feeling==='quiet')return answer.kind==='dance'?'我最喜欢收手那一下。想安静坐一会儿。':
    '念到这里，心里静下来了。余下的地方就空着吧。'
  const feelingOfIt=feeling==='surprise'?'绕了个弯，反倒更喜欢了。':
    feeling==='rhythm'?'心里也跟着轻快起来。':'我又有点好奇。'
  if(tried){
    if(a.met!==p.last?.at)return feelingOfIt
    if(answer.kind==='dance')return '走到'+(next==='window'?'窗前':'池边')+'，脚步也慢了半拍。'
    if(next==='garden')return p.last.kind==='water'?'原来水都顺着叶脉走。隔着窗可看不见。':
      '凑近才看见，大叶子底下还藏着一片小的。'
    return '退到窗前，'+detail[answer.cue]+'就只剩一点颜色了。'
  }
  if(answer.kind==='dance')return feelingOfIt+'下次走到'+(next==='window'?'窗前':'池边')+'，手还会这样停吗？'
  return feelingOfIt+(next==='garden'?'凑近山茶，还能看见什么？':
    '退到窗前，还能看清'+detail[answer.cue]+'吗？')
}
function returned(p,after){
  const {aim}=p.hope
  return p.mind.journal.findLast(x=>{
    if(x.at>p.now||dayAt(x.at)<=after)return false
    if(aim==='garden')return x.topic==='garden'&&x.at-x.observed<300000&&dayAt(x.observed)===dayAt(x.at)
    return x.choice&&(aim==='dance'||x.choice.kind==='window')
  })
}

// Keep both original readings intact. The thing she discovers by placing
// them side by side depends on the order and on the actual view outside.
function together({source,answer,aim}){
  const flower=detail[aim==='window'?source.cue:answer.cue]
  if(aim==='window'){
    if(answer.cue==='mist')return '把雾写在后面，前一句里的'+flower+'反倒清楚了。'
    if(answer.cue==='dusk')return '想让窗边那点晚霞，照一照前一句里的'+flower+'。'
    return '前一句写'+flower+'，后一句退远一点，隔着窗看它。'
  }
  if(source.cue==='mist')return '从那天写的雾里，慢慢露出了'+flower+'。'
  if(source.cue==='dusk')return '那天的晚霞还在纸上，刚好照见'+flower+'。'
  return '那天只写了窗。这回我把窗外的'+flower+'也写进来了。'
}

// A word or movement from the original attempt ties the later one to it.
// In the letter the latest line may already be printed just above this.
export function thread(p,printed=false){
  const h=p?.hope
  if(!h||p.idea)return ''
  const {source,aim,original,changed,answer}=h
  const old=start(source)
  if(answer){
    const line=printed||answer.kind==='dance'?'':'「'+reading(answer)+'」'
    const joined=answer.kind==='dance'?old+'，后半句我用手比出来了。':
      source.kind==='dance'?(printed?'这句，':line)+'合着'+old+'念，正好。':
      h.staying?'「'+reading(source)+'」'+line+'这两句，写在同一页上刚好。':line+together(h)
    return joined+ending(p)
  }
  if(p.rethink){
    const about=source.kind==='dance'?old+'，配什么话好呢？':
      aim==='dance'?'想把写'+detail[source.cue]+'的那句跳出来。':'还在给'+detail[source.cue]+'找下文。'
    return (p.rethink.pause?'':about)+anotherWay(p)
  }
  if(p.draft)return fragment(p,old)
  const then=dayAt(changed?.at??h.began),days=dayAt(p.now)-then
  const back=days>=2&&returned(p,then)
  if(back){
    const close=back.choice?.kind==='window'?'窗前':'池边'
    if(aim==='dance')return '走到'+close+'，又把'+old+'默念了一遍。手该在哪儿停呢？'
    const moment=aim==='window'?'在窗前吹风':back.kind==='water'?'给山茶浇水':'理山茶的叶子'
    return '上回'+moment+'时，还在琢磨'+old+'。'+(source.kind==='dance'?'哪句话念起来也是这个拍子呢？':'后面接什么好呢？')
  }
  if(changed){
    if(aim==='dance')return '原想去'+place[original]+'找下一句。试了试那段舞，倒想用手来接'+old+'。'
    const before=original==='dance'?'跳一小段':'去'+place[original]+'找一句'
    if(h.staying){
      const familiar=aim==='garden'?'这株山茶':'这扇窗'
      return '本来想'+before+'，写来写去，还是惦记'+familiar+'。想把'+detail[source.cue]+'和'+detail[changed.cue]+'写在一页上。'
    }
    return '本来想'+before+'。写过'+detail[changed.cue]+'，我想再去'+place[aim]+'，给'+old+'配一句。'
  }
  const dancing=favourite(p.taste,'dance')
  if(days<2&&aim==='dance'&&dancing)
    return old+'……前几次从'+where[dancing]+'回来，脚下就有了拍子。这句也能跳吗？'
  if(aim==='dance')return old+'……'+(days<2?'这句要是跳出来，手该怎么动？':'还想把它跳给自己看。')
  if(days<2&&source.kind==='dance'&&favourite(p.taste,'verse')===aim)
    return old+'，配什么话好呢？我好像在'+where[aim]+'更容易想出句子。'
  if(source.kind==='dance')return old+'，'+(days<2?'想去':'还惦记着呢。想去')+place[aim]+'找句能合上拍子的话。'
  return old+'……'+(days<2?'想去':'隔了几天，我还想去')+place[aim]+'找找下一句。'
}

// Mention a return just once, when she actually chooses the relevant
// destination a few days later. Ordinary visits need no announcement.
export function reminder(p){
  const h=p?.hope
  if(!h||h.answer||p.rethink)return ''
  if(p.draft){
    const d=p.draft
    if(dayAt(p.now)<=dayAt(d.at)||p.mind.journal.some(x=>x.at>d.at&&x.at<=p.now&&
      dayAt(x.at)>dayAt(d.at)&&(x.choice?.at===x.at||d.kind==='verse'&&x.topic==='garden')))return ''
    return d.kind==='dance'?(favourite(p.taste,'dance')?'走几步，':'想换一处落脚，')+'再试试'+gesture[d.form]+'。':
      '“'+opening(d)+'……”这回想听听下半句。'
  }
  const then=dayAt(h.changed?.at??h.began)
  if(dayAt(p.now)-then<2||returned(p,then+1))return ''
  const old=start(h.source)
  if(h.aim==='dance')return old+'……伸个懒腰，看看手能不能接下去。'
  return '去'+place[h.aim]+'看看。'+(h.source.kind==='dance'?'想给'+old+'配句话。':old+'，还缺个下文呢。')
}
export function recollection(p){
  const e=p?.leisure?.days.at(-1)
  if(!e||e.at>p.now||p.now-e.at>=36*3600000)return ''
  if(e.kind==='verse')return '「'+reading(e)+'」'
  return danceEnds[e.form]
}
export function origin(p){
  const e=p.leisure.days.at(-1)
  if(e.kind==='verse')return '看见'+detail[e.cue]+'，就想把这句话留在信里。'
  return e.cue==='window'?'走到窗边时，忽然想把伸懒腰的动作接下去。':'这一小段，是从散步前的懒腰变来的。'
}
// Use the same seven local days for remembering a place and its rhythm.
function lastWeek(p){
  const entry=p.leisure?.days.at(-1)
  if(!entry)return null
  const age=dayAt(p.now)-dayAt(entry.at)
  return age>=1&&age<=7?entry:null
}
// Borrow the pause from a line she really wrote. Its two parts determine
// how long the opening gesture lasts. A line without a pause stays whole.
export function phrasing(p){
  const reply=answers(p.hope,p.spark,p.now)
  const old=reply?p.hope.source:lastWeek(p)
  if(!p.spark||!old||old.kind===p.spark.kind)return null
  if(old.kind==='dance')return old.form===2?{pause:.5}:null
  const parts=reading(old).replace(/[。？]$/,'').split('，')
  if(reply&&old.cue==='bud'&&old.form===1)return {pause:.6,words:'花苞把一句话'}
  if(parts.length!==2)return null
  const fraction=parts[0].length/(parts[0].length+parts[1].length)
  return {pause:Math.max(.36,Math.min(.64,fraction)),words:parts[0]}
}
export function invitation(p,phrase=phrasing(p)){
  const s=p.spark
  if(answers(p.hope,s,p.now)){
    const source=p.hope.source
    if(s.kind==='dance')return '“'+(phrase?.words??firstWords(source))+'”……跳到这里停一停，再把手送出去。'
    if(source.kind==='dance')return '写写'+detail[s.cue]+'，看能不能合上'+start(source)+'。'
    if(p.hope.staying)
      return '翻到写'+detail[source.cue]+'的那一页，给'+detail[s.cue]+'也留一行。'
    if(p.draft)return '“'+opening(p.draft)+'……”上回只想到这里。今天想把这句写完。'
    return start(source)+'……想接着写'+detail[s.cue]+'。'
  }
  if(s.kind==='verse'){
    const old=p.leisure.days.findLast(x=>x.kind==='verse'&&x.cue===s.cue&&dayAt(p.now)-dayAt(x.at)<21)
    if(old)return '上回写的是“'+firstWords(old)+'”。今天想换个说法。'
    if(phrase)return '想写写'+detail[s.cue]+'。念到一半，像上回跳舞那样停一停。'
    return p.manner>.18?detail[s.cue]+'，能不能用一句话说出来？':
      '想把'+detail[s.cue]+'留在信里。只写一句。'
  }
  if(phrase?.words)return '“'+phrase.words+'”……念到这儿停一下，手也跟着停。'
  if(!s.level)return s.cue==='window'?'走到窗边的时候想，刚才那个懒腰能不能接成一段舞？':
    '散步前总要伸个懒腰。要是顺着这股劲儿转一下呢？'
  return ['今天把收手的那一下，再放慢一点。','这回，换另一只手领着走。','想试试在中间停半拍，再把手送出去。'][s.form]
}

// The next ordinary visit to the source can pick up a phrase or a gesture.
// Once she has been back, let the new experience speak for itself.
export function echo(p){
  if(p.draft||p.after&&p.after.answer.at===p.leisure.days.at(-1).at)return null
  const entry=lastWeek(p)
  if(!entry)return null
  const moving=entry.kind==='dance',window=['mist','dusk','pane'].includes(entry.cue)
  const topic=moving||window?'roam':'garden'
  if(p.mind.journal.some(x=>x.topic===topic&&dayAt(x.at)>dayAt(entry.at)))return null
  if(moving){
    if(!p.leisure.days.some(x=>x.kind==='dance'&&x.at<entry.at&&dayAt(p.now)-dayAt(x.at)<21))return null
    return {topic,lead:entry.form===1?-1:1,line:p.manner>.16?'要是让一只手先起，会怎样？':'松松肩。手腕也跟着上回那一拍走。'}
  }
  const words='“'+firstWords(entry)+'”……'
  return {topic,window,words,line:words+(window?'走一走，念念窗边想的这句。':
    p.manner>.16?'去看看山茶，还有什么没写进去？':'我想再去看看那盆山茶。')}
}

// Use the reason for the action instead of applying a catchphrase to every
// sentence. Leave precise observations and conversations with the reader alone.
export function everyday(p,id,info,fallback,day){
  const tone=p?.manner??0
  const curious=tone>=.16
  // Let the last few minutes colour an otherwise ordinary pause, even
  // before there is enough history for a lasting preference.
  const recent=p?.leisure?.days.at(-1)
  if(recent&&p.now-recent.at>=30000&&p.now-recent.at<600000){
    if(id==='think'&&recent.kind==='verse')return '“'+firstWords(recent)+'”……'+
      (curious?'这句倒过来念，听起来会怎样？':'让我在心里再念一遍。')
    if(id==='rest'&&recent.kind==='dance')return curious?
      '坐下来，手指还能接上刚才的拍子吗？':'坐下来歇歇。手腕还记得刚才那一拍。'
  }
  if(day){
    const last=p.last,own=p.state.own
    const close=at=>at>=p.mind.since&&at<=p.now&&p.now-at<360000
    const after=own&&close(own.at)&&(!last||own.at>last.at)?own.kind:
      last&&close(last.at)?last.topic:null
    if(id==='stretch'){
      if(after==='paint')return '刚才光顾着画，肩膀都快缩到耳朵边了。'
      if(after==='read')return '书先合上，背也挺一挺。'
      if(after==='garden')return '枝叶都舒展开了，我也伸个懒腰。'
      if(day.lively>.48)return '脚底下还有股劲儿，想多走几步。'
      if(day.lively<-.35)return '肩膀有点沉，慢慢松开就好。'
    }
    if(id==='window'&&after==='paint')return '低头画了一阵，想望一望远处。'
    if(id==='think'&&after==='garden')return curious?'挨得那么近的叶子，底下那片也晒得到吗？':'闭上眼，还记得叶子挨着叶子的样子。'
    if(id==='rest'&&after==='roam')return '这一圈走下来，倒有点想念坐榻了。'
    if(id==='tea'&&after==='read')return '那一句还没读够。先抿口茶。'
    if(id==='walk'&&after==='rest')return '歇够了。让脚先带着我走。'
  }
  return usualVoice(tone,id,info,fallback)
}
export function usualVoice(tone,id,info,fallback){
  if(Math.abs(tone)<.16)return fallback
  const curious=tone>=.16
  switch(id){
    case 'window':
      if(rainy(info.weather))return curious?'瓦上，檐下，哪儿的雨声更响？':'我想在窗边站一会儿，听听雨。'
      if(info.weather==='snow')return curious?'窗外哪一处先白了？去找找。':'我想等一片雪，慢慢落到底。'
      if(info.weather==='mist')return curious?'今天隔着雾能看多远？':'靠着窗，等雾薄一点。'
      if(info.night)return curious?'换到窗边，能不能多看见一盏灯？':'窗边安静。我想在那儿站一会儿。'
      return curious?'挪半步，窗里的景会变多少呢？':'我想站在窗边，等一阵风。'
    case 'walk':return curious?'今天绕远一点。说不定会碰见什么。':'慢慢走一圈。不急着去哪儿。'
    case 'think':return curious?'刚才那个念头，倒过来想想呢？':'先不急着想明白。让我静一会儿。'
    case 'rest':return curious?'腿脚先歇一歇，脑子还想再逛一圈。':'想在榻上坐一会儿，把肩膀放松。'
    case 'stretch':return curious?'这回把手伸得再高一点，试试看。':'我先松松肩。再慢慢往前走。'
    case 'tea':return curious?'先抿一小口，等会儿再尝尝。':'慢一点，等茶凉一凉。'
    case 'inspect':return curious?'今天从侧面看看，枝头还藏着什么？':'我去看看山茶。先从叶子底下看。'
    case 'prune':return curious?'底下这片叶子，也想探个头吧？':'轻一点，把挤在一起的叶子理开。'
    case 'water':return curious?'浇一点，看看水往哪边走。':'顺着盆沿，一点点浇。'
    case 'read':return curious?'换个地方翻开，会先碰到哪一句？':'想挑一句，慢慢读两遍。'
    default:return fallback
  }
}

export function seasonalAside(p,almanacInfo={}){
  const info=almanacInfo||{}
  const term=info.term
  const pentad=info.pentad??info.houLabel
  const season=info.season
  const weather=info.weather??(p?.last?.motif==='rain'||p?.last?.motif==='snow'||p?.last?.motif==='mist'?p.last.motif:'sun')
  const avoid=info.avoid??p?.heard??[]
  const seed=info.seed??p?.now??1
  const tone=p?.manner??0
  const base=seasonalWhisper({term,pentad,weather,season,seed,avoid})
  const pool=[base]
  if(term&&tone>.16)pool.push(seasonalWhisper({term,pentad,weather,season,seed:`${seed}:a`,avoid:[...avoid,base]}))
  if(term&&tone<-.16)pool.push(`已是${term}，不必着急，且听水院里的风声。`)
  if(p?.hope?.source&&term){
    const cue=detail[p.hope.source.cue]
    if(cue)pool.push(`${term}这一阵，还是惦记着${cue}。`)
  }
  return pickVariant(pool,`${seed}:${term??''}:${weather}`,avoid)||base
}

export function replyFallback(message,p,sky,almanacInfo={},recalled=null){
  const info=almanacInfo||{}
  const weather=typeof sky==='string'?sky:(sky?.weather??sky?.data?.type??info.weather??'sun')
  const term=info.term
  const pentad=info.pentad??info.houLabel
  const season=info.season
  const motif=p?.idea?.motif??p?.art?.motif??p?.last?.motif
  const pose=p?.state?.own?.kind??p?.last?.kind
  const seed=info.seed??p?.now
  return localReply({message,weather,season,term,pentad,motif,pose,seed,recalled:recalled??info.recalled??p?.recalled??null})
}

export {inkReply,reunionLine}
