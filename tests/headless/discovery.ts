import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Accounts } from '../../src/platform/host/accounts';
import { Stats } from '../../src/platform/host/stats';
import { recommendations } from '../../src/platform/ui/recommend';
import { emptyDiscovery, ratingLabel, type Discovery } from '../../src/platform/discovery';
import { check, games } from './_harness';

export default function discovery() {
  const root = mkdtempSync(join(tmpdir(), 'by-picks-'));
  const accountFile = join(root, 'people.sqlite'), statsFile = join(root, 'plays.sqlite');
  let people = Accounts.open(accountFile);
  const stats = Stats.open(statsFile), db = new DatabaseSync(statsFile);
  try {
    const [a,b,c,d] = ['Neon','June','Fort','Lime'].map(username => people.fromDiscord({id:username,username}));
    const game = games[0].id;
    const world = { builtIn: games, game: (id: string) => games.find((g) => g.id === id), privateRooms: true, stats };
    const run = (who: typeof a, action: string, fields: object = {}) => people.community.act(who,{action,game,...fields},world) as Discovery;
    function deny(f: () => void, reason: string) {
      let refused = false;
      try { f(); } catch { refused = true; }
      check(refused, reason);
    }
    deny(() => run(a,'rate',{vote:1}), 'cannot rate an unplayed game');
    deny(() => run(a,'save',{game:'live-'+'0'.repeat(24),enabled:true}), 'no Studio previews');
    deny(() => run(a,'rate',{game:'private',vote:-1}), 'only public games');
    deny(() => run(a,'rate',{vote:3}), 'a vote must be -1, 0 or 1');
    const play = (account: string, seconds: number) => db.prepare("INSERT INTO plays(game,account,started,seconds) VALUES(?,?,unixepoch(),?)").run(game,account,seconds);
    play(a.id,8);
    check(!run(a,'discovery').eligible.length,'a short open alone cannot rate');
    play(a.id,7);
    for (const p of [b,c,d]) play(p.id,30);
    check(run(a,'save',{enabled:true}).saved.join() === game,'saved');
    check(run(a,'rate',{vote:1}).saved.join() === game,'a vote preserves the bookmark');
    const other = run(b,'rate',{vote:1});
    check(!other.saved.length && !other.ratings.length,'private bookmark and no publication below the voting threshold');
    const third = run(c,'rate',{vote:-1});
    check(ratingLabel(third.ratings[0]) === '67% liked' && third.ratings[0].total === 3, 'combined anonymous result');
    check(!JSON.stringify(third).includes(a.id),'public ratings do not expose voter IDs');
    check(run(c,'rate',{vote:1}).ratings[0].up === 3,'switching sides replaces a vote');
    check(run(b,'rate',{vote:0}).ratings.length === 0,'removing a vote invalidates an aggregate');
    people.close();
    people = Accounts.open(accountFile);
    const back = run(a,'discovery');
    check(back.saved.includes(game) && back.votes.length === 1,'account preferences across server restarts');
    check(run(a,'save',{enabled:false}).votes.length === 1, 'unsaving does not erase a vote');
    run(d,'rate',{vote:1});
    people.delete(a.id);
    check(!run(d,'discovery').ratings.length,'account deletion removes votes and invalidates cached results');
    people.community.discovery.removeGame(game);
    check(!run(d,'discovery').votes.length,'deleting a game for good also clears its votes');
    const samples = ['sports','co-op','adventure','racing','sports','sports'].map((tag,i)=>({id:String(i),title:String(i),tags:[tag]}));
    const choices: Discovery = { ...emptyDiscovery(), saved:['0'], votes:[['4',-1],['2',1]] };
    const picks = recommendations(samples,[{id:'0',at:Date.now()}],choices);
    check(picks.map(p=>p.game.id).join() === '5,1,3' && picks[0].reason.includes('sports'), 'matches a favorite and omits saved and rated games');
    check(recommendations(samples,[],emptyDiscovery(),new Map([['1',4]]))[0].game.id === '1','a new player can discover active games');
  } finally {
    db.close();
    stats.close();
    people.close();
    rmSync(root,{recursive:true,force:true});
  }
}
