// Stand-in for a screen check only: no 3D. Never merge.
const CriticalPathDraw = { createView(canvas, sky) { sky.style.background = 'linear-gradient(#5b8fd0, #c9b08a)'; const f = () => {}; return { fit: f, startGame: f, handle: f, draw: f, showYard: f, hideYard: f, turnYard: f, zoomYard: f, setLook: f, setLow: f }; }, tradeColours: {} };
