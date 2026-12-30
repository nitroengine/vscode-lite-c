#include <acknex.h>
var score=0;


function test(){
  if(score>3)score=0;
     if(score==2){
  score=1;


  }
}
function main()
{
  VECTOR v;
  ENTITY* e=ent_create(NULL,v,NULL);
  e.scale_x=2;v.x=1;
}
