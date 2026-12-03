/*\
title: $:/core/modules/server/routes/get-index.js
type: application/javascript
module-type: route

GET /

\*/
"use strict";

exports.methods = ["GET","HEAD","OPTIONS"];

exports.path = /^\/$/;

exports.info = {
	priority: 100
};

exports.handler = function(request,response,state) {
    if(request.method === "HEAD" || request.method === "OPTIONS") {
        response.writeHead(200,{"Content-Type":"text/html","Allow":"GET, HEAD, OPTIONS"});
        response.end();
        return;
    }
	var text = state.wiki.renderTiddler(state.server.get("root-render-type"),state.server.get("root-tiddler")),
		responseHeaders = {
			"Content-Type": state.server.get("root-serve-type")
		};
	state.sendResponse(200,responseHeaders,text);
};
