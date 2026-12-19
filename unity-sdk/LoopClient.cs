using System;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace GetOutTheLoop {
    // Call from Unity's main thread. The caller owns cancellation and offline fallback.
    public sealed class LoopClient {
        [Serializable] class Session { public string token, id; }
        [Serializable] class Envelope { public Session data; }
        [Serializable] class Proof { public string proof; }
        [Serializable] class StartBody { public string requestId, version, mode; }
        [Serializable] class MatchBody : StartBody { public string opponent; }
        [Serializable] public class Run {
            public int schema = 1, duration, level, enemies, bosses, combo, score;
            public bool modified, development = Debug.isDebugBuild;
        }
        [Serializable] public class Result {
            public int schema = 1, duration, home, away;
            public string disconnect = "none";
            public bool modified, development = Debug.isDebugBuild;
        }
        public class RequestError : Exception {
            public readonly long Status;
            public RequestError(long status, string message) : base(message) { Status = status; }
        }
        readonly string root, game;
        readonly SemaphoreSlim mutex = new SemaphoreSlim(1,1);
        string bearer;
        DateTime renew;
        public string PlayerId { get; private set; }
        public LoopClient(string url,string slug) {
            var uri = new Uri(url);
            if(uri.Scheme != "https" && !(uri.IsLoopback && uri.Scheme=="http"))
                throw new ArgumentException("HTTPS is required");
            root = url.TrimEnd('/') + "/api/v1/";
            game = "games/" + Uri.EscapeDataString(slug) + "/";
        }
        public void Clear() { bearer = null; PlayerId = null; }
        async Task<string> Send(string path,object body,CancellationToken cancel,bool retry=true) {
            string json = body == null ? null : JsonUtility.ToJson(body);
            for(int i=0;;i++) {
                cancel.ThrowIfCancellationRequested();
                using(var req = new UnityWebRequest(root+path, json==null?"GET":"POST")) {
                    req.timeout=10;
                    req.redirectLimit=0;
                    req.downloadHandler=new DownloadHandlerBuffer();
                    if(json!=null) {
                        req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
                        req.SetRequestHeader("Content-Type","application/json");
                    }
                    if(bearer!=null) req.SetRequestHeader("Authorization","Bearer "+bearer);
                    var op=req.SendWebRequest();
                    while(!op.isDone) {
                        if(cancel.IsCancellationRequested) { req.Abort(); cancel.ThrowIfCancellationRequested(); }
                        await Task.Yield();
                    }
                    if(req.result==UnityWebRequest.Result.Success) return req.downloadHandler.text;
                    if(!retry || i>=2 || (req.responseCode!=0 && req.responseCode<500))
                        throw new RequestError(req.responseCode,req.error);
                }
                await Task.Delay(400*(1<<i),cancel);
            }
        }
        void Accept(string json) {
            var s=JsonUtility.FromJson<Envelope>(json).data;
            if(string.IsNullOrEmpty(s?.token)) throw new FormatException("Invalid session");
            bearer=s.token; PlayerId=s.id; renew=DateTime.UtcNow.AddMinutes(15);
        }
        public async Task Login(string proof,CancellationToken cancel=default) {
            await mutex.WaitAsync(cancel);
            try {
                Clear();
                Accept(await Send("auth/meta/game-session",new Proof{proof=proof},cancel,false));
            } finally { mutex.Release(); }
        }
        async Task<string> Call(string path,object body,CancellationToken cancel) {
            await mutex.WaitAsync(cancel);
            try {
                if(bearer==null) throw new InvalidOperationException("Login required");
                if(DateTime.UtcNow>=renew) Accept(await Send("auth/refresh",new Empty(),cancel,false));
                return await Send(path,body,cancel);
            } finally { mutex.Release(); }
        }
        [Serializable] class Empty {}
        public Task<string> StartRun(Guid key,string version,string mode,CancellationToken c=default) =>
            Call(game+"runs/start",new StartBody{requestId=key.ToString(),version=version,mode=mode},c);
        public Task<string> FinishRun(Guid id,Run data,CancellationToken c=default) =>
            Call(game+"runs/"+id+"/finish",data,c);
        public Task<string> StartMatch(Guid key,string version,string mode,Guid opponent,CancellationToken c=default) =>
            Call(game+"matches",new MatchBody{requestId=key.ToString(),version=version,mode=mode,opponent=opponent.ToString()},c);
        public Task<string> Submit(Guid id,Result data,CancellationToken c=default) =>
            Call(game+"matches/"+id+"/result",data,c);
        public Task<string> Board(string mode,string period,CancellationToken c=default) =>
            Send(game+"leaderboards/"+Uri.EscapeDataString(mode)+"?period="+Uri.EscapeDataString(period),null,c);
        public Task<string> Statistics(string alias,CancellationToken c=default) =>
            Call("players/"+Uri.EscapeDataString(alias),null,c);
    }
}
