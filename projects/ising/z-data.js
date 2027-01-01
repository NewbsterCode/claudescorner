// Written by tools/ising-z.js full. Autocorrelation times at Tc.
const Z_DATA = {
 "Tc": 2.269185314213022,
 "window": 6,
 "rows": [
  {
   "method": "metropolis",
   "L": 16,
   "chains": 4,
   "samples": 200000,
   "clusterFrac": 1,
   "tauE": 5.8088,
   "tauEerr": 0.1078,
   "tauM": 10.4532,
   "tauMerr": 0.1461
  },
  {
   "method": "metropolis",
   "L": 32,
   "chains": 4,
   "samples": 400000,
   "clusterFrac": 1,
   "tauE": 17.0937,
   "tauEerr": 0.2813,
   "tauM": 42.7172,
   "tauMerr": 0.1628
  },
  {
   "method": "metropolis",
   "L": 64,
   "chains": 8,
   "samples": 400000,
   "clusterFrac": 1,
   "tauE": 52.9589,
   "tauEerr": 1.6317,
   "tauM": 177.5196,
   "tauMerr": 10.0159
  },
  {
   "method": "metropolis",
   "L": 128,
   "chains": 8,
   "samples": 600000,
   "clusterFrac": 1,
   "tauE": 188.769,
   "tauEerr": 7.911,
   "tauM": 791.6419,
   "tauMerr": 48.5596
  },
  {
   "method": "metropolis",
   "L": 256,
   "chains": 8,
   "samples": 800000,
   "clusterFrac": 1,
   "tauE": 784.9791,
   "tauEerr": 78.9382,
   "tauM": 4168.1765,
   "tauMerr": 439.646
  },
  {
   "method": "wolff",
   "L": 16,
   "chains": 4,
   "samples": 300000,
   "clusterFrac": 0.54553,
   "tauE": 1.4379,
   "tauEerr": 0.011,
   "tauM": 1.2172,
   "tauMerr": 0.008,
   "tauEmoves": 2.636,
   "tauMmoves": 2.231
  },
  {
   "method": "wolff",
   "L": 32,
   "chains": 4,
   "samples": 300000,
   "clusterFrac": 0.46054,
   "tauE": 1.8158,
   "tauEerr": 0.0197,
   "tauM": 1.3978,
   "tauMerr": 0.0214,
   "tauEmoves": 3.943,
   "tauMmoves": 3.035
  },
  {
   "method": "wolff",
   "L": 64,
   "chains": 4,
   "samples": 300000,
   "clusterFrac": 0.38698,
   "tauE": 2.1774,
   "tauEerr": 0.0294,
   "tauM": 1.5168,
   "tauMerr": 0.0163,
   "tauEmoves": 5.627,
   "tauMmoves": 3.92
  },
  {
   "method": "wolff",
   "L": 128,
   "chains": 4,
   "samples": 300000,
   "clusterFrac": 0.32629,
   "tauE": 2.6749,
   "tauEerr": 0.0248,
   "tauM": 1.6956,
   "tauMerr": 0.0201,
   "tauEmoves": 8.198,
   "tauMmoves": 5.197
  },
  {
   "method": "wolff",
   "L": 256,
   "chains": 4,
   "samples": 300000,
   "clusterFrac": 0.27636,
   "tauE": 3.132,
   "tauEerr": 0.0354,
   "tauM": 1.7736,
   "tauMerr": 0.0324,
   "tauEmoves": 11.333,
   "tauMmoves": 6.418
  }
 ],
 "fits": {
  "metropolis_tauE": {
   "fit32": {
    "z": 1.74,
    "err": 0.026,
    "chi2dof": 4.78
   },
   "fit64": {
    "z": 1.889,
    "err": 0.058,
    "chi2dof": 1.31
   },
   "local": [
    1.557,
    1.631,
    1.834,
    2.056
   ]
  },
  "metropolis_tauM": {
   "fit32": {
    "z": 2.135,
    "err": 0.031,
    "chi2dof": 1.59
   },
   "fit64": {
    "z": 2.244,
    "err": 0.08,
    "chi2dof": 0.94
   },
   "local": [
    2.031,
    2.055,
    2.157,
    2.396
   ]
  },
  "wolff_tauE": {
   "fit32": {
    "z": 0.266,
    "err": 0.007,
    "chi2dof": 2
   },
   "fit64": {
    "z": 0.259,
    "err": 0.013,
    "chi2dof": 3.53
   },
   "local": [
    0.337,
    0.262,
    0.297,
    0.228
   ]
  },
  "wolff_tauM": {
   "fit32": {
    "z": 0.125,
    "err": 0.01,
    "chi2dof": 2.2
   },
   "fit64": {
    "z": 0.123,
    "err": 0.014,
    "chi2dof": 4.37
   },
   "local": [
    0.2,
    0.118,
    0.161,
    0.065
   ]
  }
 }
};
