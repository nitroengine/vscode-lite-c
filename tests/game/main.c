#include <acknex.h>
#include "guard.c"

BMAP* bar_map = "bar.pcx";
var score = 0;	// points so far

PANEL* score_panel =
{
	digits(10, 10, 4, *, 1, score);
	pos_x = 20;
	flags = SHOW;
}

function main()
{
	level_load("town.wmb");
	wait(3);
	ENTITY* enemy = ent_create("guard.mdl", vector(100,0,0), guard_walk);
	enemy.health = 50;
	enemy.pan = ifelse(score > 10, 90, 180);
	camera.arc = 70;
	while(1) {
		score_panel.alpha = 50;
		add_score(enemy, 5);
		wait(1);
	}
}
