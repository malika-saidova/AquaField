/* AquaField — ma'lumotlar: hududlar iqlimi, ekinlar, tuproqlar, sug'orish usullari, namuna xo'jalik */
"use strict";

/* Ko'p yillik o'rtacha oylik qiymatlar (taxminiy): tmax/tmin °C, p — yog'in, mm/oy */
const REGIONS = {
  sirdaryo:{name:"Sirdaryo (Guliston)",lat:40.5,lon:68.78,tmax:[5,8,15,23,29,34,36,34,29,21,13,7],tmin:[-4,-2,4,10,15,19,21,18,12,6,1,-2],p:[40,40,50,40,25,6,2,1,2,20,30,35]},
  jizzax:{name:"Jizzax",lat:40.1,lon:67.84,tmax:[6,9,15,23,29,35,37,35,30,22,14,8],tmin:[-3,-1,4,10,15,19,21,19,13,7,2,-2],p:[45,45,55,45,25,5,2,1,2,20,35,40]},
  toshkent:{name:"Toshkent",lat:41.3,lon:69.24,tmax:[6,9,15,22,28,33,36,34,29,21,13,8],tmin:[-3,-1,4,10,14,18,20,18,13,7,2,-1],p:[55,55,70,60,35,10,4,2,5,30,45,55]},
  samarqand:{name:"Samarqand",lat:39.6,lon:66.96,tmax:[7,9,15,22,28,33,35,34,29,21,14,9],tmin:[-2,-1,5,9,13,17,19,17,12,6,2,-1],p:[45,45,70,60,30,5,3,1,2,25,35,40]},
  buxoro:{name:"Buxoro",lat:39.8,lon:64.42,tmax:[7,11,17,25,31,37,39,37,31,23,15,9],tmin:[-3,-1,5,11,16,20,22,19,13,7,2,-2],p:[22,22,30,22,10,2,1,0,1,6,14,18]},
  qashqadaryo:{name:"Qashqadaryo (Qarshi)",lat:38.9,lon:65.79,tmax:[9,12,18,25,32,37,39,37,32,24,16,10],tmin:[-2,0,5,11,16,20,21,18,12,7,2,-1],p:[35,35,45,35,15,2,1,0,1,10,25,30]},
  surxondaryo:{name:"Surxondaryo (Termiz)",lat:37.2,lon:67.28,tmax:[11,14,20,27,33,38,40,38,33,25,17,12],tmin:[0,2,7,13,18,22,24,21,15,9,4,1],p:[25,25,35,25,10,1,0,0,0,5,15,20]},
  fargona:{name:"Farg'ona vodiysi",lat:40.4,lon:71.78,tmax:[4,8,16,23,28,33,35,33,29,21,13,6],tmin:[-4,-2,5,10,14,18,20,18,13,6,1,-2],p:[20,20,25,20,15,8,4,3,3,15,15,18]},
  xorazm:{name:"Xorazm (Urganch)",lat:41.5,lon:60.63,tmax:[2,5,13,23,30,35,37,35,29,20,11,4],tmin:[-7,-5,2,9,15,20,22,19,12,5,-1,-5],p:[12,12,16,12,8,3,2,1,1,5,9,12]},
  qoraqalpoq:{name:"Qoraqalpog'iston (Nukus)",lat:42.5,lon:59.61,tmax:[0,3,12,22,29,34,36,34,27,18,9,2],tmin:[-9,-7,1,8,14,19,21,19,11,4,-2,-6],p:[10,10,15,12,8,3,2,1,1,5,8,10]}
};

/* FAO-56 (Kc, faza uzunligi) va FAO-29 (sho'rga chidamlilik a, b) parametrlari */
const CROPS = {
  paxta:{name:"Paxta",plant:[4,15],L:[30,50,60,55],kc:[0.35,1.18,0.70],zr:[0.3,1.2],p:0.65,a:7.7,b:5.2},
  bugdoy:{name:"Kuzgi bug'doy",plant:[10,15],L:[30,140,40,30],kc:[0.40,1.15,0.25],zr:[0.3,1.5],p:0.55,a:6.0,b:7.1},
  pomidor:{name:"Pomidor",plant:[4,20],L:[30,40,45,30],kc:[0.60,1.15,0.80],zr:[0.3,1.0],p:0.40,a:2.5,b:9.9},
  makka:{name:"Makkajo'xori",plant:[5,1],L:[30,40,50,30],kc:[0.30,1.20,0.60],zr:[0.3,1.2],p:0.55,a:1.7,b:12.0},
  kartoshka:{name:"Kartoshka",plant:[3,20],L:[25,30,45,30],kc:[0.50,1.15,0.75],zr:[0.3,0.5],p:0.35,a:1.7,b:12.0}
};

/* Dala nam sig'imi (fc) va so'lish namligi (wp), m³/m³ */
const SOILS = {
  qumloq:{name:"Qumloq (yengil)",fc:0.12,wp:0.05},
  qumoq:{name:"Qumoq",fc:0.22,wp:0.10},
  ortaqumoq:{name:"O'rta qumoq",fc:0.30,wp:0.14},
  soz:{name:"Og'ir soz",fc:0.40,wp:0.22}
};

/* Sug'orish usullarining foydali ish koeffitsienti */
const METHODS = {
  egat:{name:"Egat orqali bostirib",eff:0.50},
  yomgir:{name:"Yomg'irlatib",eff:0.75},
  tomchi:{name:"Tomchilatib",eff:0.90}
};

const PHASES = ["Boshlang'ich","Rivojlanish","O'rta (gullash)","Pishish"];
const MONTHS = ["yan","fev","mar","apr","may","iyn","iyl","avg","sen","okt","noy","dek"];

/* Iqtisodiy boshlang'ich qiymatlar (taxminiy — foydalanuvchi o'z ma'lumotini kiritadi) */
const ECON_DEFAULTS = {
  common:{waterPrice:120, dripCost:25000000, subsidy:0, dripGain:20},
  paxta:{yield:3.5, price:9000000},
  bugdoy:{yield:6.0, price:3000000},
  pomidor:{yield:50, price:2500000},
  makka:{yield:8.0, price:3000000},
  kartoshka:{yield:25, price:3500000}
};
