// pages/proj853/v3/index.js

import {
  localData
} from "../localData.js";

const app = getApp();

const urlList = {
  config: "https://static.qinxr.cn/proj853/config.json",
  svgProd: "https://static.qinxr.cn/proj853/prod.svg",
  svgDev: "https://mtr.qinxr.cn/src/MTR2.svg",
  staticFiles: "https://static.qinxr.cn/proj853/",
  artifacts: "https://mtr.qinxr.cn/build/"
};

const DEFAULT_VIEW = {
  x: 1900,
  y: 2400,
  // z基于小米14pro测算
  z: 32
};

// zoom=1时宽度rpx
const BASE_RPX = 150;
// 原图viewBox固定为5000×5000
const SVG_SIZE = 5000;
const MIN_ZOOM = 5;
// 超过后部分WebView会限制图层尺寸
const MAX_RASTER_PX = 30000;
const MAX_ZOOM = 400;

const REPO_URL = "https://github.com/SierraQin/metro";
const REPO_TEXT = "github.com/SierraQin/metro";

const ABOUT_POINTS = [
  "本图由互联网公开资料结合作者乘车经历整理推测而成，不保证图上内容的真实性和准确性。",
  "本图仅表示线路和车站之间的逻辑关系，并非按真实比例绘制，不应被作为规划出行的依据。",
  "图中标注的各类信息为作者根据公开资料做出的推测，请以相关单位发布的信息为准。",
  "图中标注的站间距均为估计值，仅供参考，可能与设计值或运营单位公布的数值存在差异。",
  "本图仅供学习研究使用，请合理合规使用本图。"
];

function clampOffset(t, size, viewport) {
  if (size <= viewport) {
    return (viewport - size) / 2;
  }
  const lo = viewport - size;
  return t < lo ? lo : (t > 0 ? 0 : t);
}

Page({
  data: {
    navBackIcon: localData.navBackIconB64,
    dockIcons: localData.iconB64,
    cc0Logo: localData.cc0LogoB64,
    aboutPoints: ABOUT_POINTS,
    repoText: REPO_TEXT,

    winW: 0,
    winH: 0,
    basePx: 1,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    imgW: 0,
    imgH: 0,
    viewTx: 0,
    viewTy: 0,
    epoch: 0,

    defaultW: 0,
    defaultTx: 0,
    defaultTy: 0,

    svgUri: "",
    loading: true,
    loadingText: "正在加载配线图...",
    failed: false,
    isDev: false,

    prodInfo: {
      ver: "加载中",
      date: ""
    },
    devInfo: {
      shaShort: "加载中",
      date: ""
    },

    menuCurr: 0,
    allowDownload: false,
    downloadState: "idle",

    infoPos: 60,
    navbackPos: 40,
  },

  onLoad() {
    const systemInfo = app.globalData.systemInfo || wx.getSystemInfoSync();
    const winW = systemInfo.windowWidth;
    const winH = systemInfo.windowHeight;
    const basePx = winW * BASE_RPX / 750;
    const z0 = DEFAULT_VIEW.z;
    const imgW = basePx * z0;
    const svgScale = imgW / SVG_SIZE;

    const minZoom = MIN_ZOOM * Math.min(1, winH / winW);
    const maxZoom = Math.max(minZoom * 2, Math.min(MAX_ZOOM, MAX_RASTER_PX / basePx));

    let viewTx = winW / 2 - DEFAULT_VIEW.x * svgScale;
    let viewTy = winH / 2 - DEFAULT_VIEW.y * svgScale;
    viewTx = clampOffset(viewTx, imgW, winW);
    viewTy = clampOffset(viewTy, imgW, winH);

    const isDev = wx.getEnterOptionsSync().query.dev !== undefined;
    const cap = wx.getMenuButtonBoundingClientRect();

    this.baseUri = isDev ? urlList.svgDev : urlList.svgProd;
    this.retryCount = 0;

    // 不触发load时撤掉mask
    this.armLoadFallback();

    this.setData({
      winW,
      winH,
      basePx,
      minZoom,
      maxZoom,
      imgW,
      imgH: imgW,
      viewTx,
      viewTy,
      defaultW: imgW,
      defaultTx: viewTx,
      defaultTy: viewTy,
      // 新页面实例flag, 供WXS丢弃残留状态
      epoch: Date.now(),
      isDev,
      svgUri: this.baseUri,
      infoPos: cap ? cap.bottom : 60,
      navbackPos: cap ? cap.top : 40
    });

    wx.request({
      url: urlList.config,
      method: "GET",
      success: (res) => {
        if (res.data && res.data.prod) {
          this.cfg = res.data;
          this.setData({
            prodInfo: res.data.prod,
            devInfo: res.data.dev,
            allowDownload: true
          });
        }
      }
    });
  },

  onUnload() {
    this._destroyed = true;
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  },

  onShareAppMessage() {
    return {
      title: `北京地铁路网配线图 ${this.data.isDev ? "开发版" : this.data.prodInfo.ver}`,
      path: `/pages/proj853/v3/index${this.data.isDev ? "?dev" : ""}`
    };
  },

  navBackHandler() {
    wx.navigateBack({
      fail: () => {
        wx.navigateTo({
          url: "/pages/index/index"
        });
      }
    });
  },

  armLoadFallback() {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
    }
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      if (!this._destroyed && this.data.loading && !this.data.failed) {
        this.setData({
          loading: false
        });
      }
    }, 15000);
  },

  onImgLoad() {
    if (this._destroyed) {
      return;
    }
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
    }
    // 等首帧绘制后再撤mask
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      if (!this._destroyed) {
        this.setData({
          loading: false
        });
      }
    }, 80);
  },

  onImgError() {
    console.error("proj853/v3: svg image load failed");
    if (this._destroyed) {
      return;
    }
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.setData({
      loading: false,
      failed: true
    });
  },

  retry() {
    if (this.data.loading) {
      return;
    }
    this.retryCount += 1;
    const uri = `${this.baseUri}${this.baseUri.indexOf("?") >= 0 ? "&" : "?"}r=${this.retryCount}`;
    this.setData({
      failed: false,
      loading: true,
      loadingText: "正在加载配线图...",
      svgUri: ""
    });
    this.armLoadFallback();
    setTimeout(() => {
      if (!this._destroyed) {
        this.setData({
          svgUri: uri
        });
      }
    }, 50);
  },

  onGestureCommit(v) {
    if (!v || this._destroyed) {
      return;
    }
    const imgW = Number(v.imgW);
    const tx = Number(v.tx);
    const ty = Number(v.ty);
    if (!isFinite(imgW) || !isFinite(tx) || !isFinite(ty) || imgW <= 0) {
      return;
    }
    const z = imgW / this.data.basePx;
    const svgScale = imgW / SVG_SIZE;
    const x = (this.data.winW / 2 - tx) / svgScale;
    const y = (this.data.winH / 2 - ty) / svgScale;
    console.log("xyz:", {
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z * 100) / 100
    });
    this.setData({
      imgW,
      imgH: imgW,
      viewTx: tx,
      viewTy: ty
    });
  },

  onResetTap() {
    if (this.data.menuCurr !== 0) {
      this.setData({
        menuCurr: 0
      });
    }
  },

  openMenu(evt) {
    const idx = Number(evt.currentTarget.dataset.idx);
    this.setData({
      menuCurr: this.data.menuCurr === idx ? 0 : idx
    });
  },

  closeMenu() {
    if (this.data.menuCurr !== 0) {
      this.setData({
        menuCurr: 0
      });
    }
  },

  noop() {},

  switchSource(dev) {
    if (dev === this.data.isDev) {
      this.setData({
        menuCurr: 0
      });
      return;
    }
    this.baseUri = dev ? urlList.svgDev : urlList.svgProd;
    this.setData({
      isDev: dev,
      menuCurr: 0,
      failed: false,
      loading: true,
      loadingText: dev ? "正在加载开发版配线图..." : "正在加载正式版配线图...",
      svgUri: this.baseUri
    });
    this.armLoadFallback();
  },

  switch2Prod() {
    this.switchSource(false);
  },

  switch2Dev() {
    this.switchSource(true);
  },

  downloadPdf() {
    if (this.data.downloadState === "busy") {
      return;
    }
    if (!this.cfg) {
      wx.showToast({
        title: "配置尚未加载完成",
        icon: "none"
      });
      return;
    }

    const cfg = this.cfg;
    const dev = this.data.isDev;
    let fileName = "";
    let pdfUrl = "";

    if (dev) {
      const d = String(cfg.dev && cfg.dev.date || "");
      const stamp = d.length >= 10 ? d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) : "";
      fileName = `MTR${stamp}_dev-${cfg.dev.shaShort}.pdf`;
      pdfUrl = urlList.artifacts + fileName;
    } else {
      fileName = `MTR${cfg.prod.ver}.pdf`;
      pdfUrl = urlList.staticFiles + fileName;
    }

    this.setData({
      downloadState: "busy"
    });
    wx.showLoading({
      title: "正在下载",
      mask: true
    });

    wx.downloadFile({
      url: pdfUrl,
      success: (res) => {
        if (this._destroyed || res.statusCode !== 200) {
          this.downloadFailed();
          return;
        }
        try {
          const fsm = wx.getFileSystemManager();
          const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
          fsm.copyFileSync(res.tempFilePath, filePath);
          wx.shareFileMessage({
            filePath,
            fileName,
            success: () => {
              if (!this._destroyed) {
                this.setData({
                  downloadState: "idle",
                  menuCurr: 0
                });
              }
            },
            fail: () => {
              if (!this._destroyed) {
                this.setData({
                  downloadState: "idle"
                });
              }
            },
            complete: () => {
              wx.hideLoading({});
            }
          });
        } catch (err) {
          console.error("proj853/v3: copy pdf failed", err);
          this.downloadFailed();
        }
      },
      fail: () => {
        this.downloadFailed();
      }
    });
  },

  downloadFailed() {
    wx.hideLoading({});
    if (this._destroyed) {
      return;
    }
    this.setData({
      downloadState: "idle"
    });
    wx.showToast({
      title: "下载失败，请稍后重试",
      icon: "none"
    });
  },

  copyRepo() {
    wx.setClipboardData({
      data: REPO_URL
    });
  }
});