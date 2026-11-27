import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ResearchWorkspace from '../src/components/ResearchWorkspace';

test('workspace provides a separate expand control beside close, with an accessible dialog', () => {
  const html=renderToStaticMarkup(<ResearchWorkspace open onClose={()=>{}}>{()=> <input defaultValue="CNP" />}</ResearchWorkspace>);
  assert.match(html,/role="dialog"/);
  assert.match(html,/aria-modal="true"/);
  assert.match(html,/aria-label="展开工作区"/);
  assert.match(html,/aria-label="关闭工作区"/);
  assert.match(html,/w-\[min\(92vw,410px\)\]/);
});

test('closing or covering workspace keeps form mounted but inaccessible, so drafts are retained', () => {
  for(const props of [{open:false},{open:true,inert:true}]){
    const html=renderToStaticMarkup(<ResearchWorkspace {...props} onClose={()=>{}}>{()=> <input defaultValue="long protein name" />}</ResearchWorkspace>);
    assert.match(html,/value="long protein name"/);
    assert.match(html,/<aside[^>]*inert=""/);
    assert.match(html,/aria-hidden="true"/);
    assert.doesNotMatch(html,/aria-modal="true"/);
  }
});

