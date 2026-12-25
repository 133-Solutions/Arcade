# Arcade

Small browser games, built one pull request at a time. The first is BlockBreak, a brick-breaker: move the paddle, keep the ball in play, and break every brick across six levels. Some bricks take several hits, steel ones never break, bombs set off the bricks around them, and broken bricks can drop power-ups such as a wider paddle, multi-ball and a fireball. The paddle comes in four shapes you pick before each launch (flat, a dome for sharp angles, a wide scoop that aims the ball back at the middle, and a small hammer that smashes hard), and how you move it matters: sliding it drags the bounce that way, lifting it into the ball smashes the ball faster and twice as hard into the next brick, and dropping it away cushions the ball. Every level has something moving on its field: bumpers that kick the ball, portal pairs that carry it across, and rows of bricks that slide. It has three lives, a pause button and a best score kept on your device.

The second is Ironway, a railroad business game: lay track across hills and rivers, run trains between towns, farms, mines, mills and steelworks, and build a company worth $1,000,000 within ten years, before the rival railroad does. Trains can be serviced so they don't break down, stations can be upgraded, and track can be drawn straight, planned automatically between two stations, or taken up again. It has sound effects, with a mute button.

The third is Critical Path, a one-tap 3D building game: a crane slides a floor back and forth and you tap to drop it. Whatever hangs over the edge is cut off as rework, a drop that lands square is on schedule and wins a little width back, and eight floors make a storey that tops out. Seven jobs, from a corner shop to a high-rise, each add a twist (change orders, the inspector, wind, rush deliveries, night shift, rain), and there are an endless Open bid, a Daily job that is the same for everyone, and a 90-second Rush job. Finished buildings stand in a company yard, and hard hats unlock crane paint, hat colours and building finishes.

The fourth is Clean Pass, a study game for the Certified Welding Inspector exam with six ways to study: a daily review of twelve questions, welding symbol flashcards (each shows a drawn symbol and asks one thing about it), Accept or reject (a weld you can turn in 3D, its measurement and the limit for the job, and you make the call), Read the film (a drawn radiograph you sweep a viewer light across, then name what it shows), a 60-second sprint, and a timed practice exam. Questions you get right come back after 1, 3, 7, 14 and 30 days, and misses come back the same day. There are drills by topic and a report of weak spots, with progress kept on your device. The questions, symbols, welds and films are original study material drawn for the game, not real exam questions or real films.

The fifth is Grainworks, a sand puzzle: coloured sand sits in a hopper over a bench of hollow moulds. Slide a mould up under the hopper and it fills with sand of its own colour, then leaves the bench when it is full. Moulds block each other and posts don't move, sand at the bottom has to go first, spare sand fades away once its colour has no mould left to fill, and the fewer moves you take the more stars you earn. It has eight levels, sound with a mute button, and your best for each level kept on your device.

The sixth is Puppy Cottage, a decorating game for a young child, with nothing to read and nothing to lose. Level one is the house: pick a wallpaper and a floor, then fill the room with furniture, rugs, plants, pictures and fairy lights, and drag things where you like (drag one down onto the tray to take it out). Level two is the puppy salon: soap the muddy puppy, shower the suds off, dry it and brush it until it sparkles, then choose its fur, hat, collar and glasses. Then it's home for a party in the room you made. The room and the puppy are kept on your device. The room itself, the soap bubbles, sparkles and the glow of the lights are drawn by shaders (small programs for the phone's graphics chip, in `puppy-cottage/shade.js`); a browser without 3D graphics gets a plainer room and still plays.

The seventh is Deep Field, a pinball game on one full-length original table: an observatory at the edge of the sky. It has two flippers, a plunger whose pull picks the lane the ball drops into, four pop bumpers, four lanes at the top that spell DEEP, a loop up each side with a spinner, a wire ramp round the moon, three linked gates (in at one, out at the next), an observatory shut behind three drop targets, six banks of standing targets, three star buttons, slingshots, a kickback on each outlane, a post that rises between the flippers, a ball saver and a tilt for players who shove too much. The game is built round missions: three targets choose one, the moon ramp starts it, it runs on power that drains and the ramp restores, and each one finished lights the chart. A full chart is a promotion, through nine ranks, and the missions get harder as you rise; there are twenty. The ball is a rolling ball: it skids and then rolls, picks up spin, and walls rub speed off it. A flipper throws it about as hard from anywhere along the bat, and where it lies on the bat decides, evenly, where the shot goes, so shots can be aimed. The physics run in small fixed steps (`deep-field/rules.js`) on a board laid out in `deep-field/board.js`. It plays with a finger on either side of the screen or with the keyboard, has sound with a mute button, and keeps your best score and rank on your device. The artwork is painted by code, with no picture files: the look is in `deep-field/look.js`, the painting tools are in `deep-field/art.js`, and the board is lit once when the table opens (`deep-field/light.js`): every fixed part is painted in colour, in height and in gloss, and a lighting pass turns those into one picture with highlights and shadows, so the rails, bumpers and ramp look solid without any 3D graphics. Adding `?robot` to the game's address lets a test player with a person's reaction time play it (`deep-field/robot.js`), which is how the table is checked for being playable.

It's plain HTML, CSS and JavaScript with no build step, so it will run by opening `index.html`. Each game lives in its own folder (`blockbreak/`, `ironway/`, `critical-path/`, `cleanpass/`, `grainworks/`, `puppy-cottage/` and `deep-field/`). Critical Path draws its 3D scene with [Three.js](https://threejs.org/), kept in its folder as one file (`three.r159.min.js`, version r159, MIT licence; its name carries the version so phones can keep it for good instead of checking it on every visit), so there is still nothing to install or build.

## Play counts

The home page lists the most played games first. Each game's page reports one play when it opens, and the home page asks for the totals and reorders its tiles; with no totals (no connection, or the counter not set up) the tiles keep the order written in `index.html`.

The counter is anonymous: it keeps one number per game and nothing else. There are no cookies, no identifiers, no addresses and no analytics service. It is one small [Cloudflare Pages Function](https://developers.cloudflare.com/pages/functions/) in `functions/api/plays.js`, and the numbers live in a Workers KV namespace that the Pages project must have bound under the name `PLAYS` (Settings, Bindings, for both Production and Preview). Until that binding exists the counter answers "not set up" and nothing else changes. A new game needs its folder name added to `GAMES` in that file and the `count.js` line added to its page; a test fails until both are done.

## Running the tests

The tests check the game's rules and need only [Node.js](https://nodejs.org/) 22 or later, with no packages to install:

```
node --test
```

The same command runs automatically on every pull request, and the pull request shows a green check when every test passes.

## How this repo is built

Every change goes the same way, which is the point of this project:

1. **An issue** says what one piece of the game is and what "done" looks like.
2. **A branch** holds the work for that one issue, away from `main`.
3. **A pull request** shows the change, runs the automatic checks, and says `Closes #N` so the issue closes when it merges.
4. **A review and a merge** by Brandon puts it on `main`.

The open issues are the plan, one piece at a time.
