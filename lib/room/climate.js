// Fixed city centres only. The clock is a UTC timestamp; all four sites use China Standard Time.
export const cities={
  hangzhou:['杭州',30.2741,120.1551],
  suzhou:['苏州',31.2989,120.5853],
  shanghai:['上海',31.2304,121.4737],
  nanjing:['南京',32.0603,118.7969]
}
const rad=Math.PI/180,day=86400000,offset=28800000
export function chinaTime(t){
  return new Date(t+offset).toISOString().slice(11,16)
}
export function midnight(t){
  return Math.floor((t+offset)/day)*day-offset
}
export function solarPosition(time,city='hangzhou'){
  const [,lat,lon]=cities[city],phi=lat*rad
  const start=midnight(time),year=new Date(start+offset).getUTCFullYear()
  const first=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-first)/day
  // NOAA fractional year, equation of time and declination. Re-evaluate the
  // hour angle at both horizon crossings, not just at civil noon.
  function orbit(t){
    const g=2*Math.PI*((t+offset-first)/day-.5)/days
    const {cos,sin}=Math
    const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
    const decl=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
    return {noon:720+480-4*lon-eq,decl}
  }
  function crossing(side){
    let t=start+day/2
    for(let k=0;k<3;k++){
      const {noon,decl}=orbit(t)
      const h=Math.acos((Math.sin(-.833*rad)-Math.sin(phi)*Math.sin(decl))/(Math.cos(phi)*Math.cos(decl)))
      t=start+60000*(noon+side*4*h/rad)
    }
    return t
  }
  const {decl,noon}=orbit(time),hour=((time-start)/60000-noon)*rad/4
  const east=-Math.cos(decl)*Math.sin(hour)
  const up=Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(hour)
  const north=Math.cos(phi)*Math.sin(decl)-Math.sin(phi)*Math.cos(decl)*Math.cos(hour)
  return {direction:[-east,up,north],altitude:Math.asin(up)/rad,azimuth:(Math.atan2(east,north)/rad+360)%360,
    sunrise:crossing(-1),sunset:crossing(1),morning:hour<0}
}
export const conditions={sun:'晴',cloud:'多云',mist:'雾',rain:'雨',storm:'雷雨',snow:'雪'}
export const sample=type=>({type,cloud:{sun:.07,cloud:.69,mist:.92,rain:.95,storm:1,snow:.93}[type],
  wet:type==='rain'?1.2:type==='storm'?3:type==='snow'?.6:0,wind:10,from:128})

export const times = { now: '此刻', dawn: '清晨', day: '午后', dusk: '落日', night: '夜色' }

// Time presets follow the solar crossings on the selected city's current day.
// The weather is a lighting choice, never a report of observed conditions.
export function roomSky({city='hangzhou', weather='sun', time='now'}={}, now=Date.now()) {
  const dayStart = midnight(now)
  const sun = solarPosition(now, city)
  const fixed = {now, dawn:sun.sunrise+23*60000, day:dayStart+14*3600000,
    dusk:sun.sunset-23*60000, night:dayStart+21*3600000}
  const t = Number.isInteger(time) ? dayStart+time*60000 : fixed[time]
  return {time:t, pos:t===now ? sun : solarPosition(t,city), data:sample(weather)}
}
