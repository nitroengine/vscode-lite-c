#define health skill[20]

// Gives points when an enemy is weak
function add_score(ENTITY* who, amount)
{
	if (who != NULL) { if (who.health < 20) score += amount; }
}

// Walks a guard around
action guard_walk()
{
	my.health = 100;
	VECTOR speed;
	vec_set(speed, nullvector);
	while (my.health > 0) {
		speed.x = 5 * time_step;
		c_move(my, speed, nullvector, GLIDE);
		wait(1);
	}
}
