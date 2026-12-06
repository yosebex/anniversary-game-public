export const recoveryCooldownMs=3000;

export function canRecoverKart(car,now){
  return !!car?.recoveryEnabled&&!car.bot&&!car.retired&&car.finished==null&&
    !(car.airborneUntil>now)&&!(car.magnetUntil>now)&&
    (!car.recoveredAt||now-car.recoveredAt>=recoveryCooldownMs)&&
    (car.wallContact||Math.max(car.speed,car.reverseSpeed||0)<=4);
}
