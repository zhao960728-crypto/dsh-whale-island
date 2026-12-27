# 来源与许可

小屿沿用鲸屿原画 `lib/ds-hero.webp` 和骨骼模型 `lib/room/xiaoyu.glb`。水院沿用项目中的建筑、家具、道具和院景。

木地板、木饰面、织物、墙面材质来自 [Poly Haven](https://polyhaven.com/license)，采用 CC0。源资产有 [Wood Floor](https://polyhaven.com/a/wood_floor)、[Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01)、[Wool Boucle](https://polyhaven.com/a/wool_boucle)、[Fabric Pattern 07](https://polyhaven.com/a/fabric_pattern_07) 和 [Plastered Wall 02](https://polyhaven.com/a/plastered_wall_02)。本地保存 WebP 色彩和法线纹理。

太阳位置计算参考 [NOAA 太阳位置公式](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)。二十四节气与七十二候太阳视黄经推算参考 Jean Meeus《Astronomical Algorithms》第 25 章。环境声景、池水涟漪、古琴泛音、烹茶提示铃与竹风铃由浏览器原生 Web Audio API 程序化实时合成，水波焦散、窗雨滑落、萤火虫、茶烟、四时飘花、柔光柱与水墨皴法由本地 GLSL 着色器与 Canvas 2D 绘制，不附带外部音频、贴图或第三方文本生成依赖。

1.13.0 宣纸手写笔迹、长信记忆与水院氛围设计参考了开源社区中的以下实现思路并全部以零依赖原生代码重写：kijkdoos、TalkingHead、mame、hicortex、xuan-paper-ink-lab、perfect-freehand、rain-shader、threejs-fireflies 与 three-good-godrays。

1.15.0 四时花瓣/竹叶着色器与空间立体声像参考了开源社区中的 Leonxlnx/sakura-realm 与 oliverdon/spatial 实现思路，同样全部以零依赖原生代码重写。

1.16.0 水彩/水墨后处理、L-System 山茶生长、程序化房间混响、CRDT 同步与 stdio MCP 协议参考了开源社区中的 craftzdog/ghibli-style-shader、spite/genuary-2022、ZaneAtega/Three-js-Anime-Shader、jmanasseh29/the-garden、SkyeShark/SeedThree、vlcn-io/cr-sqlite、automerge/automerge-repo、notthetup/auralizr、fiorastudio/buddy 与 modelcontextprotocol/ext-apps 设计思路，全部以零依赖原生代码实现。

默认天气为本地预设。仅当用户主动点击「实况」且允许实况天气时，本机服务才会向 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0）请求所选城市的当前气象数据；仅当用户主动配置并启用本机 API 网桥时，本机服务才会向用户指定的 OpenAI 兼容端点发送轻润色、回语、印象提炼或语音朗读（`/audio/speech`）请求。

Windows 独立版另外附带 Node.js 运行环境。对应版本的 Node.js 和所含第三方代码的版权及许可全文，随运行环境保存在 `app/runtime/LICENSE`。

项目内置 [Three.js r160](https://github.com/mrdoob/three.js/tree/r160)。独立 HTML 内嵌同一许可。

```text
Three.js MIT License
Copyright 2010-2023 Three.js Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
