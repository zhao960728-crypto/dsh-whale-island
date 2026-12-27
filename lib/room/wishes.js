import {canWater,indoors,latest,motifFor,partOfDay,practiced} from './interests.js'
import {dayAt} from './life.js'
import {cardFor,clearWater,makeCard,pairedWith,pondPlan,sighting,surprise,unresolved} from './notebook.js'
import {disposition,original,subjectFor} from './character.js'
import {everyday,echo,reminder} from './voice.js'

// Each thought is tied to an observation, an action in the room or a
// completed experience. The original light stays with an unfinished sketch.
const views={
  pond:['池子里的云会动，我想画它。','先留一片白，给水里的云。','把云留在了水里。'],
  rain:['雨把月洞门里的水点皱了。','想试试，只画涟漪能不能看出雨。','没画雨丝，只画了几圈水纹。'],
  mist:['雾把远处的树藏起来了。','远处轻一点，近处再浓一点。','给远山留了几笔很淡的墨。'],
  snow:['雪落在檐角，像一条白边。','不涂白，空出屋檐那一线。','檐上的雪，是我留下的纸白。'],
  sunrise:['天刚亮，水面比天还亮。','给水面添一抹杏黄。','画了清晨最先亮起来的那块水。'],
  sunset:['夕阳一会儿就没了，得看仔细。','先铺一层橘色，天慢慢暗。','把落日画了两遍，水里还有一个。'],
  lamp:['灯笼的影子落到池子里了。','这回只用一点暖色。','给夜色点了一盏小灯。'],
  sprout:['那两片嫩叶，绿得不太一样。','一片偏黄，一片偏青。想把它们画下来。','画了山茶的第一对嫩叶。'],
  bud:['想趁山茶还没开，记下花苞的样子。','花苞只露出一点点红。','把山茶含苞的样子留在了纸上。'],
  flower:['山茶开了，想给它画一张。','外面的花瓣深，里面的浅。','新开的那朵山茶，画好了。']
}
const subjects={pond:'池子里的云',rain:'雨点落下的地方',mist:'雾里的远山',snow:'落雪的屋檐',sunrise:'清晨的水光',
  sunset:'水里的落日',lamp:'那一点灯火',sprout:'两片嫩叶',bud:'枝头的花苞',flower:'新开的山茶'}
export function afterthought(art){
  return '想再看看画里的'+subjects[art.motif]+'。'
}
const frames={
  reed:['隔着芦苇看，桥会不会只剩一弯？想试试。','今天试试从芦苇缝里看那座桥。','芦苇遮了一点岸，桥倒显得远了。'],
  gate:['想借月洞门做个画框，看看能装下多少水。','今天想把那座桥收进月洞门里。','框进门里，水院变成小小的一圈。'],
  open:['想把门框留在画外，看看水面能铺多远。','今天把整片水面留给那座桥。','没了那圈门框，水好像一直流到纸外。']
}
const waitForLight={
  pond:'云散了以后，桥底下那块白会变成什么？想再画一张。',
  mist:'雾散了，想从这里再看看山的轮廓。',
  snow:'等檐上那条白边不见了，想在这里再画一次。',
  lamp:'我给灯影留了个位置。换个天色，这儿会是什么呢？',
  sunrise:'天刚亮的时候水比天亮。别的时候也这样吗？',
  sunset:'想再画一次这座桥，看看没有夕阳的水是什么颜色。'
}
export function thought(p){
  const aim=p?.intention
  if(!aim)return ''
  if(aim.changed)return aim.mode==='frame'?'天色总也没换。我倒可以换个地方看。':
    '不等晴天了。就在原来的地方，画画天色的变化。'
  // Recall what led up to this drawing, never a later event from a sync.
  const memory=p.character?.days.findLast(d=>d.at<=aim.source.at&&dayAt(aim.source.at)-dayAt(d.at)<14)
  if(aim.mode==='frame'&&memory?.why==='across'&&aim.style==='reed')
    return '换个岸，先遇见的鱼就变了。隔着芦苇看桥呢？'
  if(aim.mode==='light'&&aim.source.motif==='mist'&&memory?.why==='recognised')
    return '我记得那尾锦鲤的花色。雾散了，想看看我记的山形准不准。'
  if(aim.mode==='frame')return frames[aim.style][0]
  return waitForLight[aim.source.motif]||'换个天色，想在原处再画一回。'
}
function takeUp(aim,motif){
  return aim.mode==='frame'?frames[aim.style][1]:
    '还记得'+subjects[aim.source.motif]+'吗？这回想在原处画'+subjects[motif]+'。'
}
// An unfinished action travels immediately. A question raised by a finished
// drawing can wait for the subject to change. Neither is a scheduled task.
const curious=(p,motif)=>unresolved(p.mind,p.notebook,motif,p.now)
const fishNames={redcap:'白底红斑的',gold:'金色的',orange:'橘白相间的'}
const firstSight=(p,at)=>sighting(p.notebook,p.mind.since,at)
const outing=p=>pondPlan(p.notebook,p.mind.since,p.now,p.character)
export function discovery(p,at){
  const seen=firstSight(p,at)
  if(!seen||seen.at!==at)return ''
  const guess=seen.expected
  const name=fishNames[seen.fish]
  if(seen.contrast)return seen.contrast===seen.fish?'换到桥这边，还是先遇见了'+name+'那尾。':
    '换到这边，先看清的是'+name+'那尾。也许和我站的位置有关。'
  if(guess&&guess!==seen.fish)return '还以为会先看见'+fishNames[guess]+'那尾。咦，先看清的是'+name+'。'
  if(guess)return '第一眼又认出了'+name+'那尾。这回猜中了。'
  return {gold:'水底一闪，原来是尾金色的锦鲤。',redcap:'我认得出这尾了，白背上有两块红。',orange:'橘白相间的那尾，摆尾巴的时候真好看。'}[seen.fish]
}
function toBank(p,info,wish,random){
  if(wish.id!=='watch'||!p.notebook||!clearWater(info))return wish
  const plan=outing(p)
  // She can remember where to look. What actually comes into sight is
  // independent of that guess and never changes the swimming paths.
  const last=p.notebook.sightings.findLast(x=>x.at>=p.mind.since&&x.at<=p.now&&dayAt(p.now)-dayAt(x.at)<14)
  // The two banks expose different fish. Let the outcome change her mind
  // without letting the next outing manufacture the same evidence forever.
  const shift=last?(last.bank==='west'?1:-1)*p.lean*.11:0
  const bank=plan?.bank??(random()>.52-shift?'east':'west')
  let reason=plan?.wait?'上回猜错了。我想在原处多等一会儿。':
    plan?.retry?'上回猜错了。今天换到桥那边，看看会先遇见谁。':
    plan?.contrast?'会不会因为我总站在同一处？去桥的另一边试试。':
    plan?.expected?'我猜这回也会先看见'+fishNames[plan.expected]+'那尾。去瞧瞧？':wish.reason
  if(!plan&&last&&wish.topic==='roam'){
    if(p.lean>.32&&bank!==last.bank)reason='总有些东西要换个地方才看得见。去桥那边吧。'
    if(p.lean<-.32&&bank===last.bank)reason='还是上回那块石头。站久一点，也许会有变化。'
  }
  if(wish.study)reason=wish.reason
  return {...wish,bank,reason,guess:plan?.expected??null}
}
export function wondering(p){
  if(!p||p.idea)return ''
  if(p.intention)return thought(p)
  if(p.last&&p.last.at===p.character?.wish?.finished&&p.now-p.last.at<90000)return ''
  if(curious(p,'flower'))return practiced(p.mind,'garden')<3?'等它开了，我想从同一个角度再画一次。':
    '想把这朵花也画下来，和那张花苞比一比。'
  if(curious(p,'pond'))return '等水面静下来，再去找找云的倒影吧。'
  const plan=outing(p)
  if(plan?.contrast)return '总是先看到'+fishNames[plan.contrast]+'那尾。要是我换个地方呢？'
  if(plan?.expected)return '下次去池边，还会先认出'+fishNames[plan.expected]+'那尾吗？'
  const rethink=surprise(p.notebook,p.mind.since,p.now)
  if(rethink&&disposition(p.character,rethink.at)<-.23)return '没猜中。我倒想回到那块石头上，多等一会儿。'
  if(rethink)return dayAt(rethink.at)===dayAt(p.now)?
    '我还以为会是'+fishNames[rethink.expected]+'那尾。明天换到桥那边试试。':'上回没猜对，想去桥的另一边看看。'
  if(curious(p,'bud')&&practiced(p.mind,'garden')===1)return '过几天再来，叶子中间会不会冒出花苞？'
  return ''
}
const timing={morning:'这几天一早',afternoon:'这几天到了午后',evening:'这几天一到晚上'}
const routes={
  watch:'去池边走走，看看风往哪儿吹。',
  window:'屋里也能走一圈，走到窗边就好。'
}
const routines={
  paint:'常想画一幅水院。',garden:'总想先看看那盆山茶。',roam:'喜欢先走一圈，再坐下来。'
}
const sequences={
  paint:{garden:'搁下笔，我常会惦记那盆山茶。',roam:'画完一张，我喜欢起来走一圈。'},
  garden:{paint:'这阵子看完山茶，常想回来画两笔。',roam:'照料好山茶，我喜欢再四处走走。'},
  roam:{paint:'走一圈回来，常有东西想画。',garden:'这几回散完步，我又去看了山茶。'}
}
// A picture can bring back a particular walk. Match the sighting to the
// actual stop, not to another fish encountered later while sketching.
function remembered(p){
  const next=p.pattern.following,past=next?.last
  if(!past||next.done||past.kind!=='paint'||next.kind!=='paint'||p.now-past.at>7*86400000)return null
  const card=p.notebook?.cards.find(c=>c.at===past.at)
  if(!card||card.observed<past.fromAt)return null
  if(past.from==='roam'&&card.fish){
    const seen=firstSight(p,past.fromAt)
    if(seen?.at!==past.fromAt||seen.fish!==card.fish)return null
    const today=firstSight(p,next.fromAt)
    const fish=today?.at===next.fromAt?today.fish:null
    return {card,fish,line:'那回从池边回来，我画了'+fishNames[card.fish]+'那尾。'}
  }
  if(past.from==='garden'&&['sprout','bud','flower'].includes(card.motif))
    return {card,plant:p.plant,line:'那回看过山茶，我画了'+subjects[card.motif]+'。'}
  return null
}
export function routineLine(p){
  const next=p?.pattern?.following
  if(next&&!p.idea){
    const memory=remembered(p)
    if(memory)return memory.line
    if(next.habit&&(!next.done||next.habit===p.last?.topic))return sequences[next.from][next.habit]
  }
  const before=p?.pattern?.place.changedFrom
  if(before==='watch')return '以前总爱往池边跑，这两回倒都停在了窗前。'
  if(before==='window')return '原来总在窗边站一会儿，这两回都走到了池边。'
  if(!p?.ritual)return p?.view==='window'?'就算天晴，我好像也更喜欢在窗边吹风。':
    p?.view==='watch'?'这阵子走着走着，总会走到水边。':''
  const when=partOfDay(p.now)
  return timing[when]+'，我'+routines[p.ritual]
}
// Her letter can always say what she did. When speaking on her own,
// notice a change, or a new connection between two real experiences.
export function remark(p){
  const note=p?.last
  if(!note||p.idea)return reflection(p)
  const {journal,since}=p.mind
  const recently=x=>x.at>=since&&x.at<note.at&&dayAt(note.at)-dayAt(x.at)<=4
  if(note.topic==='paint'){
    const card=cardFor(p.notebook,note)
    // Leave a familiar view in the letter. A new pairing or a question
    // answered by this drawing still deserves a word of its own.
    if(card&&card.from===null&&!original(p.character,p.notebook,card)&&
       p.notebook.cards.some(x=>recently(x)&&x.from===null&&x.fish===card.fish&&x.motif===card.motif&&x.style===card.style))return ''
    return reflection(p)
  }
  const visits=journal.filter(x=>x.topic===note.topic&&x.at>=since)
  const walk=note.topic==='roam'
  if(walk&&discovery(p,note.at)){
    const seen=firstSight(p,note.at)
    const prior=p.notebook.sightings.findLast(recently)
    if(prior&&!prior.contrast&&!seen.contrast&&(!seen.expected||seen.expected===seen.fish)&&
      prior.fish===seen.fish&&prior.expected===seen.expected)return ''
    return reflection(p)
  }
  if(walk&&note.times.length>1)return ''
  // Alternating leaf care and watering can sound just as repetitive as
  // doing the same thing twice. Keep new growth and a new connection below.
  const earlier=!walk&&visits.length>4?visits.slice(3,-1).findLast(x=>x.kind===note.kind):visits.at(-2)
  if(!earlier||dayAt(note.at)-dayAt(earlier.at)>3||note.kind!==earlier.kind||
     (walk?note.motif!==earlier.motif:visits.length<=4))return reflection(p)
  function justBefore(entry){
    const item=journal[journal.indexOf(entry)-1]
    if(item&&item.at>=since&&entry.at-item.at<600000&&dayAt(item.at)===dayAt(entry.at))return item
  }
  const from=justBefore(note),prior=justBefore(earlier)
  if(!from||from.motif!==note.motif||
     from.topic===prior?.topic&&from.motif===prior.motif&&from.kind===prior.kind)return ''
  // Later walks replace the latest entry for a date. Its earlier hours
  // still tell us when the same two activities were already close together.
  if(note.motif==='rain'&&visits.some(x=>recently(x)&&x.motif==='rain'&&x.kind===note.kind&&
    journal.some(y=>y.topic===from.topic&&y.motif===from.motif&&dayAt(y.at)===dayAt(x.at)&&
      y.times.some(t=>t>=since&&x.times.some(end=>end>t&&end-t<600000)))))return ''
  const curious=p.manner>.16
  if(note.kind==='window'&&note.motif==='rain'){
    if(from.topic==='garden')return curious?'从这儿听，哪一声是雨点碰到了叶子？':'刚才在花盆边听得见一滴一滴。到窗前，雨声连成一片了。'
    if(from.topic==='paint'&&from.motif==='rain')return curious?'刚才画的那一圈水纹，要配多大一声雨？':'刚才画水纹的时候，倒忘了听雨。'
  }
  if(!walk&&from.kind==='window'&&from.motif==='rain')return '到了山茶旁边，窗前那阵雨声就轻了。'
  return ''
}
export function reflection(p){
  if(!p)return ''
  if(p.idea){
    if(p.idea.topic==='paint')return '还有幅画没画完。'+(discovery(p,p.idea.at)||views[p.idea.motif][1])
    if(p.idea.topic==='garden')return '还惦记着那盆山茶，想再看看枝头。'
    return p.now-p.idea.at>10*60000?'上回没走成，还想去吹吹风。':'刚活动开，想找个能吹到风的地方。'
  }
  const note=p.last
  if(!note)return ''
  const n=practiced(p.mind,note.topic)
  const days=p.mind.journal.filter(x=>x.topic===note.topic).length
  if(note.topic==='paint'){
    const card=cardFor(p.notebook,note)
    const earlier=original(p.character,p.notebook,card)
    if(earlier){
      if(p.character.wish.mode==='frame')return frames[card.style][2]
      if(earlier.motif==='snow')return '屋檐上那道白边没了。把两张放在一起，就看出来了。'
      if(earlier.motif==='mist')return '这下看清山的轮廓了。原来上回那几笔画得太轻。'
      if(earlier.motif==='pond'&&card.motif==='rain')return '上回留给云的空白，这回正好拿来画雨。'
      return '桥还在老地方。上回是'+subjects[earlier.motif]+'，这回是'+subjects[card.motif]+'。'
    }
    const pair=pairedWith(p.notebook,card)
    const previous=p.mind.journal.filter(x=>x.topic==='paint').at(-2)
    if(note.motif==='flower'&&(pair||previous?.subjects.includes('bud')))return '上回还是花苞，纸上的山茶也开了。'
    if(pair?.motif==='sprout')return '还是那两片叶子。中间多了一点红，你看。'
    if(pair?.motif==='rain')return '上回画水纹的地方，这回能看见云了。'+(card.fish?'云底下游过一尾'+fishNames[card.fish]+'锦鲤。':'')
    const lastCard=card&&p.notebook.cards.findLast(x=>x.at<card.at&&x.at>=p.mind.since)
    if(card?.fish&&lastCard?.fish===card.fish&&lastCard.motif!==card.motif&&lastCard.style===card.style)
      return '上一张画的是'+subjects[lastCard.motif]+'，这张是'+subjects[card.motif]+'。两张里都有'+fishNames[card.fish]+'那尾。'
    if(card?.fish)return '画了'+fishNames[card.fish]+'那尾。'+
      (card.style==='gate'?'借月洞门当画框，圈住这一小片水。':
       card.style==='reed'?'它躲在芦苇旁边。':views[note.motif][2])
    if(note.motif==='rain'&&previous?.motif==='pond')return '上回画的那片云，被雨点揉开了。'
    if(card?.style==='gate')return '试着把'+subjects[note.motif]+'画进月洞门里。门外的，留白就好。'
    if(card?.style==='reed')return '这回让芦苇挡住一点桥。'+views[note.motif][2]
    return views[note.motif][2]+(n===2?'又添了几枝垂柳。':'')
  }
  if(note.topic==='garden'){
    const care=note.kind==='water'?'给山茶浇过水了。':'理了理山茶的叶子。'
    if(days>3&&p.manner>.16)return care+(note.kind==='water'?'水一下就钻进土里了。根会先从哪边喝到呢？':'从侧面看，花瓣是不是多了一层？')
    if(days>3&&p.manner<-.16)return care+(note.kind==='water'?'最后一滴，慢慢渗进去了。':'叶子舒展开了。这样就很好。')
    if(days>3)return care+(note.kind==='water'?'水沿着盆边慢慢渗下去了。':'最小的那片叶子，也接住了一点光。')
    return care+['','新梢上多了两片嫩叶。','新梢上结了个小花苞。','新梢上那朵花开了。'][n]
  }
  if(note.kind==='window'){
    if(note.motif==='rain')return p.manner>.16?'在窗前听了好一会儿。落在瓦上和落在叶子上，怎么差这么多？':'走到窗前，跟着雨声慢慢呼了口气。'
    if(note.motif==='snow')return p.manner>.16?'从窗前看出去，雪先把哪儿盖白了呢？':'在窗前松了松肩，看雪落了好一会儿。'
    if(p.manner>.16)return '走到窗前，忽然想知道，站得再高一点会看见什么？'
    if(p.manner<-.16)return '走到窗前，站了一会儿。肩膀慢慢松下来了。'
    return '在屋里走了一圈，停在窗前吹风。'
  }
  return discovery(p,note.at)||(p.view==='watch'?'我喜欢走到水边，停下来做几次深呼吸。':'走到池塘边，肩膀也慢慢松下来了。')
}

export function nextPursuit(p,info,needs,goal,random){
  if(!p||needs.tired||needs.thirst>.86)return null
  const {mind,now,state,idea,available,pattern}=p
  const inside=indoors(info)
  const looking=clearWater(info)&&outing(p)
  const memoryOfPractice=echo(p)
  if(idea){
    const {topic,at}=idea
    const age=now-at
    let level=practiced(mind,topic)
    let id,reason,label,motif=idea.motif
    if(topic==='paint'){
      if(!p.art||dayAt(p.art.at)!==dayAt(now))level=Math.min(3,level+1)
      id='work';label='写生'
      reason=age>90000?'接着画上次没画完的那张。':views[motif][1]
    }else if(topic==='garden'){
      const dry=canWater(mind,state,now,info)
      id=dry?'water':'prune'
      label=dry?'浇花':'理叶'
      reason=dry?'给山茶浇一点，慢慢来。':inside?'今天先理理叶子，水壶放着吧。':'浇过水了，我理一理叶子就好。'
      if(!inside||info.night)reason=everyday(p,id,info,reason)
    }else{
      const {kind,pull}=pattern.place
      // A prediction about a fish is an invitation, not a permanent reason
      // to favour the pond. Leave room to try the other stop even on day five.
      const outside=looking?.72:info.weather==='mist'?.38:info.weather==='sun'?.55:.5
      const free=!inside&&age<300000&&dayAt(at)===dayAt(now)&&
        !['rain','snow','lamp'].includes(idea.motif)
      const seek=free&&needs.day?.returning,follow=free&&needs.day?.follow
      const turn=seek==='window'?-.37:seek==='watch'?.34:
        (follow==='window'||follow==='watch')?(follow==='window'?-.32:.32)*p.after.weight:
        memoryOfPractice?.window?-.15:0
      const preference=free&&!seek&&!follow?needs.day?.stopBias??0:0
      const chance=Math.max(.18,Math.min(.82,outside+(kind==='watch'?.3:-.32)*pull+turn+preference))
      id=inside||random()>=chance?'window':'watch';label='调息'
      reason=inside&&p.view==='watch'?'有点惦记池边那阵风。今天先走到窗前。':
        !inside&&p.view&&p.view!==id?id==='window'?'今天想换个地方，就在窗前吹吹风。':'今天想绕远一点，走到水边去。':
        !inside&&p.view===id?id==='window'?'还是想去我喜欢的那扇窗。':'还是喜欢走到水边去。':routes[id]
      if(id==='window'&&!p.view)reason=everyday(p,id,info,reason)
      if(seek===id)reason=reminder(p)||reason
    }
    const wish={id,reason,label,topic,motif,began:at,level}
    if(topic==='paint'&&p.notebook){
      wish.card=makeCard(mind,p.notebook,{motif,at:now,observed:at},level,p.character)
      const aim=subjectFor(p.character,p.notebook,motif,at)
      if(aim&&wish.card.seed===aim.source.seed)wish.reason=age>90000?'接着画那张想和旧画摆在一起的。':takeUp(aim,motif)
    }
    return toBank(p,info,wish,random)
  }
  if(!available.length||p.last&&now-p.last.at<26000||goal==='read')return null
  // Time since a real activity, the conditions outside, and her own
  // repeated choices all matter. A preference never removes alternatives.
  const morning=info.hour>=6&&info.hour<11
  let motif=motifFor(info)
  const sameStudy=p.art&&dayAt(p.art.at)===dayAt(now)&&p.art.subjects.includes(motif)
  const bloom=curious(p,'flower')
  const checkBud=bloom&&practiced(mind,'garden')===2
  const revisitPlant=bloom&&p.plant==='flower'
  const revisit=revisitPlant||curious(p,'pond')&&motif==='pond'&&!sameStudy
  const aim=!revisit&&!sameStudy&&subjectFor(p.character,p.notebook,motif,now)
  const weights={
    paint:revisit?13:aim?10:p.plant?8:info.dusk||info.dawn||inside?6:3.6,
    garden:checkBud?13:morning?6:inside?1.2:2.7,
    roam:1.8+needs.still*8+(!inside?1.6:0)+(looking?4:0)
  }
  // One reason to return, not two stacked bonuses. Once she has started
  // this part of the day, give the next choice its own context.
  const next=pattern.following
  const lean=!pattern.started?pattern.opening:next&&!next.done?next:null
  const memory=remembered(p)
  const newStudy=!revisit&&!aim&&(memory?.plant||memory?.fish&&clearWater(info)&&!sameStudy)
  const options=[]
  for(const topic of available){
    if(needs.resume&&topic!==needs.resume.topic)continue
    if(topic==='paint'&&sameStudy&&!p.plant)continue
    let weight=weights[topic]
    const last=latest(mind,topic)
    if(!last||last.at<mind.since||dayAt(now)-dayAt(last.at)>=28)weight+=1.25
    if(topic===lean?.kind)weight*=1+2.5*lean.pull
    if(topic===memoryOfPractice?.topic)weight*=1.35
    if(topic==='roam'&&!inside)weight*=1+.38*p.lean
    if(topic==='garden')weight*=1-.32*p.lean
    if(topic==='paint'&&p.intention&&!aim&&!p.plant&&!revisit)weight*=.6
    if(topic==='paint'&&newStudy)weight*=1.45
    if(p.last?.topic===topic&&now-p.last.at<600000)weight*=.4
    if(needs.day)weight*=Math.max(.12,needs.day.pull[topic])
    options.push({topic,weight})
  }
  if(!options.length)return null
  let roll=random()*options.reduce((n,o)=>n+o.weight,0)
  const topic=(options.find(o=>(roll-=o.weight)<=0)||options.at(-1)).topic
  const level=practiced(mind,topic)
  const habit=!pattern.started&&topic===p.ritual
  const previous=latest(mind,topic)
  let id,label,reason
  if(topic==='paint'){
    const plant=needs.resume?needs.resume.plant:
      !aim&&p.plant&&(revisit?revisitPlant:newStudy?memory.plant:sameStudy||random()<.74)
    if(plant)motif=p.plant
    id=plant?'inspect':inside?'window':'watch';label='取景'
    reason=revisit?(plant?'记得那张花苞吗？想照着原来的角度再画一回。':'水面静了，再画一幅没有雨点的。'):
      plant?views[motif][0]:previous?.motif===motif&&level>=2?
      '还是这扇门，换一处细节画画看。':habit?'又到了我喜欢画画的时候。':views[motif][0]
  }else if(topic==='garden'){
    id='inspect';label='看花'
    reason=checkBud?'上次画的那个花苞，开了没有呢？':habit?'照老习惯，先看看山茶。':
      ['想看看山茶枝头有没有新芽。','上回那两片嫩叶，还好吗？','想看看花苞有没有打开。','去看看新开的那朵山茶。'][level]
    if(!checkBud&&!habit&&level>=3)reason=everyday(p,id,info,reason)
  }else{
    id='stretch';label=level>=2?'松肩':'舒展'
    reason=needs.still>.4?'坐得有点久，起来松松肩。':
      habit?'这个时候，我总想起来走走。':morning?'先伸个懒腰，再看看院子。':'有点坐不住，想活动一下。'
    if(!habit&&needs.still<=.4)reason=everyday(p,id,info,reason,needs.day)
  }
  if(topic==='paint'&&aim){
    return toBank(p,info,{id,label,reason:takeUp(aim,motif),topic,motif,began:null,level,study:true},random)
  }else if(topic==='paint'&&newStudy){
    if(memory.plant)reason='上回画了'+subjects[memory.card.motif]+'，这回想画'+subjects[motif]+'。'
    else if(memory.fish===memory.card.fish)reason='又是'+fishNames[memory.fish]+'那尾。想换个画法。'
    else reason='上回画了'+fishNames[memory.card.fish]+'那尾，今天想画'+fishNames[memory.fish]+'那尾。'
  }else if(next?.habit&&!next.done&&options.length>1&&!revisit&&!checkBud&&needs.still<=.4){
    reason=next.habit===topic?sequences[next.from][topic]:{
      paint:'今天想趁这会儿的光，先画上几笔。',garden:'今天倒想先去看看那盆山茶。',roam:'今天想换个顺序，先去走走。'
    }[topic]
  }
  const wish={id,label,reason,topic,motif,began:null,level}
  const familiar=previous&&previous.at>=mind.since&&dayAt(now)-dayAt(previous.at)<=3
  if(familiar){
    if(topic==='roam'&&(dayAt(previous.at)===dayAt(now)||previous.motif===motif&&needs.still<=.4&&!next?.habit))wish.quiet=true
    // The action still has a reason in the room. Let a real memory or a
    // new intention below take priority over announcing a familiar routine.
    if(topic!=='paint'&&!checkBud&&level>=3&&needs.still<=.4&&
      (habit&&pattern.opening.last?.kind===topic||next?.habit===topic&&!next.done||topic==='garden'&&!next?.habit))
      wish.quiet=true
    if(topic==='paint'&&previous.motif===motif&&level>=2&&!revisit&&!newStudy)wish.quiet=true
    // Leave a familiar setup in the pose description. The next observation,
    // a new comparison or a fragment of her own can have the spoken line.
    if(level>=2&&!newStudy&&!revisit&&!checkBud&&!next?.habit&&
      (topic==='paint'?habit||mind.journal.some(x=>x.topic==='paint'&&x.at>=mind.since&&
        dayAt(now)-dayAt(x.at)<=3&&x.subjects.includes(motif)):topic==='roam'&&needs.still<=.4))
      wish.quiet=true
    if(needs.day?.familiarSky&&level>=3&&topic!=='paint'&&!checkBud&&!next?.habit)wish.quiet=true
  }
  if(needs.resume)wish.quiet=true
  if(memoryOfPractice?.topic===topic){
    if(memoryOfPractice.lead)wish.lead=memoryOfPractice.lead
    if(memoryOfPractice.words&&!needs.resume)wish.recall=memoryOfPractice.words
    if(!checkBud&&needs.still<=.4&&(!next?.habit||next.done)){
      wish.reason=memoryOfPractice.line
      wish.quiet=!!needs.resume
    }
  }
  if(p.draft?.kind==='dance'&&topic==='roam'&&needs.day?.returning)wish.lead=p.draft.form===1?-1:1
  if(p.after?.answer.kind==='dance'&&topic==='roam'&&needs.day?.follow&&!p.after.tried)
    wish.lead=p.after.answer.form===1?-1:1
  if(!needs.resume&&!checkBud&&needs.still<=.4&&
    (topic==='garden'&&needs.day?.returning==='garden'||topic==='roam'&&needs.day?.returning==='dance')){
    const line=reminder(p)
    if(line){
      wish.reason=line
      wish.quiet=false
    }
  }
  return toBank(p,info,wish,random)
}
