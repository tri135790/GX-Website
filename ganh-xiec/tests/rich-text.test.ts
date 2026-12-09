import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plainDocument,richPlain,safeLink,validDocument} from '../lib/gx/rich-text.ts';
test('plain historical content stays literal and keeps line breaks',()=>{
 const text='<script>old text</script>\nTiếng Việt\n';
 assert.equal(richPlain(plainDocument(text)),text);assert.ok(validDocument(plainDocument(text),text));
});
test('rich text validates marks, document version, text parity and links',()=>{
 const d={version:1,paragraphs:[[{text:'Nội dung',bold:true,italic:true,underline:true,href:'https://example.com/a'}]]};
 assert.ok(validDocument(d,'Nội dung'));
 assert.equal(validDocument(d,'Different'),false);assert.equal(validDocument({...d,version:2},'Nội dung'),false);
 for(const href of ['javascript:alert(1)','data:text/html,a','https://a\n.test','//example.com','file:///tmp/file']){assert.equal(safeLink(href),false);assert.equal(validDocument({...d,paragraphs:[[{text:'Nội dung',href}]]},'Nội dung'),false);}
 for(const href of ['https://example.com','http://example.com','mailto:user@example.com'])assert.ok(safeLink(href));
 assert.equal(validDocument({...d,paragraphs:[[{text:'Nội dung',bold:'true'}]]},'Nội dung'),false);
});
