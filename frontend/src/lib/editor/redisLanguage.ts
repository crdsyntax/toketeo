import { StreamLanguage, type StreamParser } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

export const REDIS_LANGUAGE_ID = 'redis-command';

export const REDIS_COMMANDS = [
  'APPEND', 'AUTH', 'BGREWRITEAOF', 'BGSAVE', 'BITCOUNT', 'BITFIELD', 'BITOP', 'BITPOS',
  'BLPOP', 'BRPOP', 'BRPOPLPUSH', 'BZPOPMAX', 'BZPOPMIN',
  'CLIENT', 'CLUSTER', 'COMMAND', 'CONFIG', 'DBSIZE', 'DEBUG', 'DECR', 'DECRBY', 'DEL',
  'DISCARD', 'DUMP', 'ECHO', 'EVAL', 'EVALSHA', 'EXEC', 'EXISTS', 'EXPIRE', 'EXPIREAT',
  'FLUSHALL', 'FLUSHDB', 'GEOADD', 'GEODIST', 'GEOHASH', 'GEOPOS', 'GEORADIUS',
  'GET', 'GETDEL', 'GETEX', 'GETRANGE', 'GETSET',
  'HDEL', 'HEXISTS', 'HGET', 'HGETALL', 'HINCRBY', 'HINCRBYFLOAT', 'HKEYS', 'HLEN',
  'HMGET', 'HMSET', 'HSCAN', 'HSET', 'HSETNX', 'HSTRLEN', 'HVALS',
  'INCR', 'INCRBY', 'INCRBYFLOAT', 'INFO', 'KEYS', 'LASTSAVE',
  'LINDEX', 'LINSERT', 'LLEN', 'LPOP', 'LPOS', 'LPUSH', 'LPUSHX', 'LRANGE', 'LREM',
  'LSET', 'LTRIM', 'MGET', 'MIGRATE', 'MONITOR', 'MOVE', 'MSET', 'MSETNX', 'MULTI',
  'OBJECT', 'PERSIST', 'PEXPIRE', 'PEXPIREAT', 'PFADD', 'PFCOUNT', 'PFMERGE', 'PING',
  'PSETEX', 'PSUBSCRIBE', 'PTTL', 'PUBLISH', 'PUBSUB', 'PUNSUBSCRIBE', 'QUIT',
  'RANDOMKEY', 'RENAME', 'RENAMENX', 'RESTORE', 'ROLE', 'RPOP', 'RPOPLPUSH', 'RPUSH',
  'RPUSHX', 'SADD', 'SAVE', 'SCAN', 'SCARD', 'SCRIPT', 'SDIFF', 'SDIFFSTORE', 'SELECT',
  'SET', 'SETBIT', 'SETEX', 'SETNX', 'SETRANGE', 'SHUTDOWN', 'SINTER', 'SINTERSTORE',
  'SISMEMBER', 'SLAVEOF', 'SLOWLOG', 'SMEMBERS', 'SMOVE', 'SORT', 'SPOP', 'SRANDMEMBER',
  'SREM', 'SSCAN', 'STRLEN', 'SUBSCRIBE', 'SUNION', 'SUNIONSTORE', 'SWAPDB', 'TIME',
  'TOUCH', 'TTL', 'TYPE', 'UNLINK', 'UNSUBSCRIBE', 'UNWATCH', 'WAIT', 'WATCH',
  'XACK', 'XADD', 'XLEN', 'XPENDING', 'XRANGE', 'XREAD', 'XREVRANGE', 'XTRIM',
  'ZADD', 'ZCARD', 'ZCOUNT', 'ZINCRBY', 'ZINTERSTORE', 'ZLEXCOUNT', 'ZPOPMAX', 'ZPOPMIN',
  'ZRANGE', 'ZRANGEBYLEX', 'ZRANGEBYSCORE', 'ZRANK', 'ZREM', 'ZREMRANGEBYLEX',
  'ZREMRANGEBYRANK', 'ZREMRANGEBYSCORE', 'ZREVRANGE', 'ZREVRANGEBYLEX',
  'ZREVRANGEBYSCORE', 'ZREVRANK', 'ZSCAN', 'ZSCORE', 'ZUNIONSTORE',
] as const;

const REDIS_OPTIONS = new Set([
  'WITHSCORES', 'MATCH', 'COUNT', 'LIMIT', 'BY', 'GET', 'REV', 'EX', 'PX', 'NX', 'XX',
  'GT', 'LT', 'CH', 'INCR', 'KEEPTTL', 'BEFORE', 'AFTER',
]);

const COMMAND_SET = new Set<string>(REDIS_COMMANDS);
const OPTION_SET = new Set<string>(REDIS_OPTIONS);

const redisParser: StreamParser<{ inString: '"' | "'" | null }> = {
  startState: () => ({ inString: null }),

  token(stream, state) {
    if (state.inString) {
      if (stream.match(/\\\\./)) return 'string.escape';
      if (stream.match(state.inString === '"' ? /"/ : /'/)) {
        state.inString = null;
        return 'string.quote';
      }
      stream.next();
      return 'string';
    }

    if (stream.sol()) {
      stream.eatSpace();
      if (stream.peek() === '#') {
        stream.skipToEnd();
        return 'comment';
      }
    }

    if (stream.match('"')) {
      state.inString = '"';
      return 'string.quote';
    }
    if (stream.match("'")) {
      state.inString = "'";
      return 'string.quote';
    }
    if (stream.match(/-?\d+(\.\d+)?/)) return 'number';
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const word = stream.current().toUpperCase();
      if (COMMAND_SET.has(word)) return 'keyword';
      if (OPTION_SET.has(word)) return 'atom';
      stream.backUp(stream.current().length);
    }
    if (stream.match(/^[^\s"'#]+/)) return 'identifier';
    if (stream.match(/[{}()[\],;]/)) return 'delimiter';

    stream.next();
    return null;
  },
};

export const redisLanguage = StreamLanguage.define({
  ...redisParser,
  tokenTable: {
    keyword: t.keyword,
    atom: t.constant(t.bool),
    number: t.number,
    string: t.string,
    'string.quote': t.string,
    'string.escape': t.escape,
    comment: t.lineComment,
    identifier: t.name,
    delimiter: t.punctuation,
  },
});
