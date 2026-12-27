import * as T from './three.js'

const MAX_STAGE = 8
const LEAF_TINTS = ['#285939', '#356c44', '#46804d', '#589054']
const BLOOM_TINTS = ['#d4445c', '#e56e83', '#f194a5']

function createRng(seed) {
  let a = (Math.floor(Number.isFinite(seed) ? seed : 101) >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1
  return [x / len, y / len, z / len]
}

function clampVecRadius(x, y, z) {
  const dx = x - 0.015
  const dz = z - 0.005
  const r = Math.hypot(dx, dz)
  const maxR = 0.31
  if (r > maxR) {
    const k = maxR / r
    return [0.015 + dx * k, Math.min(0.86, y), 0.005 + dz * k]
  }
  return [x, Math.min(0.86, Math.max(0.39, y)), z]
}

// Deterministic L-System camellia canopy layered by care stage (0..8).
export function generateCamelliaTree(stage = 0, seed = 101) {
  const s = Math.max(0, Math.min(MAX_STAGE, Math.floor(Number.isFinite(stage) ? stage : 0)))
  const normSeed = Math.floor(Number.isFinite(seed) ? seed : 101)
  if (s <= 1) {
    return { stage: s, seed: normSeed, branches: [], leaves: [], buds: [], blooms: [] }
  }

  const rand = createRng(normSeed)
  const branches = []
  const leaves = []
  const buds = []
  const blooms = []

  const rootPos = [0.015, 0.405, 0.005]
  const rootAngles = [0.45, 2.55, 4.65]

  function growNode(pos, dir, length, radius, depth, minStage) {
    const nextPos = clampVecRadius(
      pos[0] + dir[0] * length,
      pos[1] + dir[1] * length,
      pos[2] + dir[2] * length
    )
    const r1 = Math.max(0.0028, radius * 0.68)
    branches.push({
      minStage,
      from: pos,
      to: nextPos,
      r0: radius,
      r1,
      depth
    })

    // Add foliage clusters along branches and tips
    const leafCount = depth === 0 ? 2 : 3
    for (let i = 0; i < leafCount; i++) {
      const a = rand() * Math.PI * 2
      const spread = 0.014 + rand() * 0.024
      const t = 0.55 + rand() * 0.45
      const lp = [
        pos[0] + (nextPos[0] - pos[0]) * t + Math.cos(a) * spread,
        pos[1] + (nextPos[1] - pos[1]) * t + (rand() - 0.3) * 0.015,
        pos[2] + (nextPos[2] - pos[2]) * t + Math.sin(a) * spread
      ]
      leaves.push({
        minStage: i === 0 ? minStage : Math.min(MAX_STAGE, minStage + (depth > 1 ? 1 : 0)),
        pos: lp,
        dir: normalize3(Math.cos(a) * 0.75 + dir[0] * 0.35, 0.42 + rand() * 0.35, Math.sin(a) * 0.75 + dir[2] * 0.35),
        scale: 0.058 + rand() * 0.032,
        tint: LEAF_TINTS[Math.floor(rand() * LEAF_TINTS.length)]
      })
    }

    if (depth >= 1) {
      const flowerDir = normalize3(dir[0] * 0.6 + (rand() - 0.5) * 0.5, 0.78 + rand() * 0.28, dir[2] * 0.6 + (rand() - 0.5) * 0.5)
      if (depth === 1 && minStage <= 3) {
        buds.push({
          minStage: Math.max(2, minStage),
          pos: [nextPos[0] + flowerDir[0] * 0.012, nextPos[1] + 0.008, nextPos[2] + flowerDir[2] * 0.012],
          dir: flowerDir,
          scale: 0.85 + rand() * 0.22
        })
        blooms.push({
          minStage: Math.max(3, minStage + 1),
          pos: [nextPos[0] + flowerDir[0] * 0.01, nextPos[1] + 0.012, nextPos[2] + flowerDir[2] * 0.01],
          dir: flowerDir,
          scale: 0.92 + rand() * 0.28,
          tint: BLOOM_TINTS[Math.floor(rand() * BLOOM_TINTS.length)]
        })
      } else {
        const budStage = Math.min(MAX_STAGE, Math.max(2, minStage))
        buds.push({
          minStage: budStage,
          pos: [nextPos[0] + flowerDir[0] * 0.014, nextPos[1] + 0.009, nextPos[2] + flowerDir[2] * 0.014],
          dir: flowerDir,
          scale: 0.82 + rand() * 0.24
        })
        if (depth >= 2 || rand() > 0.35) {
          blooms.push({
            minStage: Math.min(MAX_STAGE, Math.max(3, minStage)),
            pos: nextPos,
            dir: flowerDir,
            scale: 0.88 + rand() * 0.3,
            tint: BLOOM_TINTS[Math.floor(rand() * BLOOM_TINTS.length)]
          })
        }
      }
    }

    if (depth >= 3) return

    const childCount = depth === 0 ? 2 : 2
    const baseAzimuth = Math.atan2(dir[2], dir[0])
    for (let c = 0; c < childCount; c++) {
      const side = c === 0 ? -1 : 1
      const yaw = baseAzimuth + side * (0.48 + rand() * 0.34) + (rand() - 0.5) * 0.2
      const lift = 0.52 + rand() * 0.36 - depth * 0.05
      const cDir = normalize3(Math.cos(yaw) * 0.82, Math.max(0.28, lift), Math.sin(yaw) * 0.82)
      const childStage = Math.min(MAX_STAGE, minStage + c + (depth === 0 ? 0 : 1))
      growNode(
        nextPos,
        cDir,
        length * (0.72 + rand() * 0.14),
        r1,
        depth + 1,
        childStage
      )
    }
  }

  for (let i = 0; i < rootAngles.length; i++) {
    const a = rootAngles[i] + (rand() - 0.5) * 0.28
    const dir = normalize3(Math.cos(a) * 0.62, 0.78 + rand() * 0.18, Math.sin(a) * 0.62)
    const startMinStage = i < 2 ? 2 : 4
    growNode(rootPos, dir, 0.092 + rand() * 0.022, 0.0095, 0, startMinStage)
  }

  const stripStage = ({ minStage, ...rest }) => rest
  return {
    stage: s,
    seed: normSeed,
    branches: branches.filter(x => x.minStage <= s).map(stripStage),
    leaves: leaves.filter(x => x.minStage <= s).map(stripStage),
    buds: buds.filter(x => x.minStage <= s).map(stripStage),
    blooms: blooms.filter(x => x.minStage <= s).map(stripStage)
  }
}

export function createCamelliaGrowthLayer(scene) {
  const root = new T.Group()
  root.name = 'camellia-growth'
  root.userData.dynamic = true
  root.position.set(3.331, 0.007, -3.82)
  root.visible = false
  scene?.add?.(root)

  const pivotY = 0.405
  const canopy = new T.Group()
  canopy.position.set(0.015, pivotY, 0.005)
  root.add(canopy)

  const barkMat = new T.MeshStandardMaterial({ color: '#563c2e', roughness: 0.76 })
  const stamenMat = new T.MeshStandardMaterial({ color: '#eab84b', roughness: 0.45 })
  const leafMats = new Map(
    LEAF_TINTS.map(c => [c, new T.MeshStandardMaterial({ color: c, roughness: 0.4, side: T.DoubleSide })])
  )
  const bloomMats = new Map(
    BLOOM_TINTS.map(c => [c, new T.MeshStandardMaterial({ color: c, roughness: 0.45, side: T.DoubleSide })])
  )

  const leafGeo = (() => {
    const g = new T.PlaneGeometry(1, 1, 3, 4)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i) * 2
      const v = p.getY(i) + 0.5
      const w = 0.36 * Math.sin(Math.pow(Math.max(0, v), 0.58) * Math.PI)
      p.setXYZ(i, s * w, v * 0.16 + 0.02 * Math.abs(s), v * 0.94 - 0.12 * v * v)
    }
    g.computeVertexNormals()
    return g
  })()

  const petalGeo = (() => {
    const g = new T.PlaneGeometry(1, 1, 4, 4)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i) * 2
      const v = p.getY(i) + 0.5
      const w = Math.sin(Math.pow(Math.max(0, v), 0.58) * Math.PI) * 0.58
      p.setXYZ(i, s * w, v * 0.95, 0.22 * Math.sin(v * Math.PI))
    }
    g.computeVertexNormals()
    return g
  })()

  const budGeo = new T.SphereGeometry(0.011, 8, 7)
  const stamenGeo = new T.SphereGeometry(0.0055, 7, 6)
  const upVec = new T.Vector3(0, 1, 0)
  const tmpDir = new T.Vector3()
  const tmpFrom = new T.Vector3()
  const tmpTo = new T.Vector3()
  const tmpMid = new T.Vector3()

  const dynamicGeos = []
  let currentStage = -1
  let currentSeed = -1
  let disposed = false

  function clearCanopy() {
    while (canopy.children.length) {
      canopy.remove(canopy.children[canopy.children.length - 1])
    }
    while (dynamicGeos.length) {
      dynamicGeos.pop()?.dispose?.()
    }
  }

  function orientGroup(node, dir) {
    tmpDir.set(dir[0], dir[1], dir[2]).normalize()
    node.quaternion.setFromUnitVectors(upVec, tmpDir)
  }

  function sync(stage = 0, seed = 101) {
    if (disposed) return
    const s = Math.max(0, Math.min(MAX_STAGE, Math.floor(Number.isFinite(stage) ? stage : 0)))
    const sd = Math.floor(Number.isFinite(seed) ? seed : 101)
    if (s === currentStage && sd === currentSeed) return
    currentStage = s
    currentSeed = sd

    clearCanopy()
    if (s <= 1) {
      root.visible = false
      return
    }

    const tree = generateCamelliaTree(s, sd)

    for (const br of tree.branches) {
      tmpFrom.set(br.from[0] - 0.015, br.from[1] - pivotY, br.from[2] - 0.005)
      tmpTo.set(br.to[0] - 0.015, br.to[1] - pivotY, br.to[2] - 0.005)
      const len = tmpFrom.distanceTo(tmpTo)
      if (len < 1e-4) continue
      const geo = new T.CylinderGeometry(br.r1, br.r0, len, 6)
      dynamicGeos.push(geo)
      const mesh = new T.Mesh(geo, barkMat)
      tmpMid.addVectors(tmpFrom, tmpTo).multiplyScalar(0.5)
      mesh.position.copy(tmpMid)
      tmpDir.subVectors(tmpTo, tmpFrom).normalize()
      mesh.quaternion.setFromUnitVectors(upVec, tmpDir)
      mesh.castShadow = true
      mesh.receiveShadow = true
      canopy.add(mesh)
    }

    for (const lf of tree.leaves) {
      const mat = leafMats.get(lf.tint) || leafMats.get(LEAF_TINTS[0])
      const holder = new T.Group()
      holder.position.set(lf.pos[0] - 0.015, lf.pos[1] - pivotY, lf.pos[2] - 0.005)
      orientGroup(holder, lf.dir)
      const blade = new T.Mesh(leafGeo, mat)
      blade.scale.set(lf.scale, lf.scale, lf.scale)
      blade.rotation.x = 0.72
      holder.add(blade)
      canopy.add(holder)
    }

    for (const b of tree.buds) {
      const mat = bloomMats.get(BLOOM_TINTS[0])
      const holder = new T.Group()
      holder.position.set(b.pos[0] - 0.015, b.pos[1] - pivotY, b.pos[2] - 0.005)
      orientGroup(holder, b.dir)
      holder.scale.setScalar(b.scale)
      const bud = new T.Mesh(budGeo, mat)
      bud.scale.set(0.95, 1.25, 0.95)
      holder.add(bud)
      canopy.add(holder)
    }

    for (const fl of tree.blooms) {
      const mat = bloomMats.get(fl.tint) || bloomMats.get(BLOOM_TINTS[0])
      const holder = new T.Group()
      holder.position.set(fl.pos[0] - 0.015, fl.pos[1] - pivotY, fl.pos[2] - 0.005)
      orientGroup(holder, fl.dir)
      holder.scale.setScalar(fl.scale)
      for (let k = 0; k < 5; k++) {
        const petPivot = new T.Group()
        petPivot.rotation.y = (k * Math.PI * 2) / 5
        const pet = new T.Mesh(petalGeo, mat)
        pet.scale.set(0.028, 0.032, 0.028)
        pet.position.set(0, 0, 0.0025)
        pet.rotation.x = 1.05
        petPivot.add(pet)
        holder.add(petPivot)
      }
      const center = new T.Mesh(stamenGeo, stamenMat)
      center.position.y = 0.006
      holder.add(center)
      canopy.add(holder)
    }

    root.visible = true
  }

  function update(t = 0, wind = 10) {
    if (disposed || !root.visible) return
    const safeT = Number.isFinite(t) ? t : 0
    const safeWind = Number.isFinite(wind) ? wind : 10
    const w = Math.min(2.2, Math.max(0.2, safeWind * 0.06))
    canopy.rotation.z = Math.sin(safeT * 0.95) * 0.018 * w
    canopy.rotation.x = Math.cos(safeT * 0.72 + 0.6) * 0.012 * w
  }

  function dispose() {
    if (disposed) return
    disposed = true
    clearCanopy()
    leafGeo.dispose?.()
    petalGeo.dispose?.()
    budGeo.dispose?.()
    stamenGeo.dispose?.()
    barkMat.dispose?.()
    stamenMat.dispose?.()
    for (const m of leafMats.values()) m.dispose?.()
    for (const m of bloomMats.values()) m.dispose?.()
    root.parent?.remove?.(root)
  }

  return {
    group: root,
    sync,
    update,
    dispose,
    get stage() {
      return currentStage
    }
  }
}
