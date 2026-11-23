import dns from 'node:dns';

// Resolve hostnames over IPv4 only. On the server, the AAAA (IPv6) query for the TTA API gets no
// answer, so every cold lookup waited 5 s for the resolver timeout and fetches hit their 8 s limit.
// The TTA API has no IPv6 address, so nothing is lost. net/fetch read dns.lookup at call time.
const lookup = dns.lookup;
(dns as any).lookup = (hostname: string, options: any, callback?: any) => {
  if (typeof options === 'function') { callback = options; options = {}; }
  else if (typeof options === 'number') options = { family: options };
  return (lookup as any)(hostname, { ...options, family: 4 }, callback);
};
