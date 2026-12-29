// Lines marked "error" are refused by GameStudio. The one marked "warning" crashes the game.
#include <acknex.h>

enum COLORS { RED_ONE, BLUE_ONE };	// error

function mistakes()
{
	ENTITY* enemy = NULL;
	VECTOR here; VECTOR there;
	var a = 5; var b;

	b = (a > 3 ? 1 : 2);	// error
	b = ifelse(a > 3, 1, 2);	// this is how Lite-C does it

	for (var i = 0; i < 10; i++) { b += 1; }	// error
	var n; for (n = 0; n < 10; n++) { b += 1; }	// this is how Lite-C does it

	here = there;	// error
	vec_set(here, there);	// this is how Lite-C does it

	if (enemy != NULL && enemy.x > 1) { b = 3; }	// warning
	if (enemy != NULL) { if (enemy.x > 1) { b = 3; } }	// this one is safe
}
