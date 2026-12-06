// Drawing: reads the game state and paints it on the canvas. It holds no rules.

const BlockBreakDraw = (() => {
  const COLOURS = {
    background: '#1d2030',
    paddle: '#4fc3f7',
    ball: '#f4f5fa',
    score: '#f4f5fa',
    rows: ['#ef5350', '#ff8a65', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc'], // top row first
  };

  // Sizes the canvas to the biggest play area that fits the space the page gives it
  // (the screen, less the thumb pad on a phone), and paints the state at that size.
  function createView(canvas, area) {
    const context = canvas.getContext('2d');
    const space = canvas.parentElement;
    let scale = 1;

    function fit() {
      scale = Math.min(space.clientWidth / area.width, space.clientHeight / area.height);
      const ratio = window.devicePixelRatio || 1;
      canvas.style.width = `${area.width * scale}px`;
      canvas.style.height = `${area.height * scale}px`;
      canvas.width = Math.round(area.width * scale * ratio);
      canvas.height = Math.round(area.height * scale * ratio);
      context.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0);
    }

    // Turns a point on the screen into a position along the paddle's axis, in play-area units.
    // The paddle's axis runs across the screen for now; this is the one place that knows that.
    function toPaddleAxis(point) {
      return (point.clientX - canvas.getBoundingClientRect().left) / scale;
    }

    // How far in a point on the screen is from the paddle's edge of the play area, in play-area units.
    // Past that edge, off the play area, it's below zero.
    function toDepth(point) {
      return (canvas.getBoundingClientRect().bottom - point.clientY) / scale;
    }

    function draw(game) {
      context.fillStyle = COLOURS.background;
      context.fillRect(0, 0, game.area.width, game.area.height);

      for (const brick of game.bricks) {
        context.fillStyle = COLOURS.rows[brick.row % COLOURS.rows.length];
        context.fillRect(brick.x, brick.y, brick.width, brick.height);
      }

      const { paddle } = game;
      context.fillStyle = COLOURS.paddle;
      context.fillRect(paddle.x - paddle.width / 2, paddle.y, paddle.width, paddle.height);

      const { ball } = game;
      context.fillStyle = COLOURS.ball;
      context.beginPath();
      context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      context.fill();

      // Top right, because the link back to the Arcade sits top left.
      context.fillStyle = COLOURS.score;
      context.font = 'bold 7px system-ui, sans-serif';
      context.textAlign = 'right';
      context.textBaseline = 'top';
      context.fillText(String(game.score), game.area.width - 3, 4);
    }

    fit();
    return { fit, draw, toPaddleAxis, toDepth };
  }

  return { createView };
})();
