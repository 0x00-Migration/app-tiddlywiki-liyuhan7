/*\
title: $:/plugins/dopame/acde-compat/history-write-route.js
type: application/javascript
module-type: route
\*/
"use strict";
exports.methods = ["PUT","DELETE"];
exports.path = /^\/(?:recipes\/default|bags\/default)\/tiddlers\/(.+)$/;
exports.info = {priority:200};
exports.handler = function(request,response,state) {
    try {
        var deleting = request.method === "DELETE",
            title = $tw.utils.decodeURIComponentSafe(state.params[0]),
            history = require("$:/plugins/dopame/acde-compat/history.js");
        if(!state.urlInfo.pathname.includes(deleting ? "/bags/" : "/recipes/")) {
            state.sendResponse(405,{"Content-Type":"application/json"},JSON.stringify({error:"Method not allowed"}));
            return;
        }
        if(!deleting) {
            var fields = JSON.parse(state.data);
            if(!fields || typeof fields !== "object" || Array.isArray(fields)) throw Object.assign(new Error("Tiddler fields must be an object"),{status:400});
        }
        history.capture(state.wiki.getTiddler(title),deleting ? "delete" : "update");
        // Retain the upstream save/delete behaviour, including ETags and skinny fields.
        require(deleting ? "$:/core/modules/server/routes/delete-tiddler.js" : "$:/core/modules/server/routes/put-tiddler.js").handler(request,response,state);
    } catch(error) {
        state.sendResponse(error.status || (error instanceof SyntaxError ? 400 : 500),{"Content-Type":"application/json"},JSON.stringify({error:error.message}));
    }
};
