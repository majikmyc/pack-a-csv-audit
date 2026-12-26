// Run using node --test tests/3pl-audit.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const src=html.slice(html.indexOf('    // Tool 1: 3PL Auditor'),html.indexOf('    // Tool 2: QBO Missing Bank-Feed Diff'));
const fields=['txt3plOrders','txt3plInvoice','lbl3plSummary','out3plReport','btnCopy3pl','btnDl3pl'];
const nodes=Object.fromEntries(fields.map(id=>[id,{value:'',textContent:'',disabled:false}]));
const doc={getElementById:id=>nodes[id]};
const api=Function('document','checkDisclaimer',src+'\nreturn {audit3pl,run3plAudit,loadSample3pl,clear3plReport}')(doc,()=>true);
const O='order_id,actual_oz,expected_pick_fee\n', I='order_id,billed_oz,billed_pick_fee,shipping_surcharge\n';
const OS='order_id,shipment_id,actual_oz,expected_pick_fee,expected_shipping_surcharge\n';
const IS='order_id,shipment_id,invoice_line_id,billed_oz,billed_pick_fee,shipping_surcharge\n';
const cases=[
 ['legacy split requires review',O+'SPLIT,10,2.50',I+'SPLIT,10,2.50,0\nSPLIT,10,2.50,0',0,2,'AMBIGUOUS_ORDER'],
 ['matched split shipments',OS+'SPLIT,S1,10,2.50,0\nSPLIT,S2,10,2.50,0',IS+'SPLIT,S1,L1,10,2.50,0\nSPLIT,S2,L2,10,2.50,0',0,0,'MATCHED'],
 ['unmatched invoice',O+'A,10,2.50',I+'UNKNOWN,20,3.50,5.00',0,1,'MISSING_ORDER_EVIDENCE'],
 ['unknown dimensional charge',O+'DIM,10,2.50',I+'DIM,20,2.50,4.00',0,1,'DIMENSIONAL_WEIGHT_CHECK'],
 ['agreed surcharge',OS+'DIM,S1,10,2.50,4.00',IS+'DIM,S1,L1,20,2.50,4.00',0,0,'MATCHED'],
 ['known pick and surcharge variance',OS+'A,S1,10,2.50,1.00',IS+'A,S1,L1,20,3.50,4.00',400,0,'SURCHARGE_VARIANCE'],
 ['repeat line id',OS+'A,S1,10,2.50,0\nA,S2,10,2.50,0',IS+'A,S1,L1,10,3.50,0\nA,S2,L1,10,3.50,0',0,2,'REPEATED_INVOICE_LINE_ID'],
 ['blank expected fee',O+'A,10,',I+'A,10,3.00,0',0,1,'MISSING_OR_INVALID_PICK_FEE'],
 ['duplicate expected row',O+'A,10,2.50\nA,10,4.00',I+'A,10,3.00,0',0,1,'AMBIGUOUS_ORDER'],
 ['quoted comma',O+'"A,1",10,2.50',I+'"A,1",10,3.00,0',50,0,'PICK_FEE_VARIANCE'],
 ['formula ID escaped',O+'=2+2,10,2.50',I+'=2+2,10,3.00,0',50,0,"'=2+2"],
 ['decimal precision',O+'A,10,0.10',I+'A,10,0.30,0',20,0,'0.20'],
 ['missing billed surcharge',O+'A,10,2.50',I+'A,10,2.50,',0,1,'MISSING_OR_INVALID_SURCHARGE'],
 ['mixed shipment evidence',OS+'A,S1,10,2.50,0\nA,,10,2.50,0',IS+'A,S1,L1,10,3.50,0',0,1,'AMBIGUOUS_SHIPMENT'],
 ['invalid numeric data',O+'A,10,abc',I+'A,10,3.00,0',0,1,'MISSING_OR_INVALID_PICK_FEE'],
 ['same shipment multiple invoice lines',OS+'A,S1,10,2.50,0',IS+'A,S1,L1,10,3.50,0\nA,S1,L2,10,2.50,0',0,2,'AMBIGUOUS_SHIPMENT']
];
for(const [name,o,i,total,review,token] of cases) test(name,()=>{
 const r=api.audit3pl(o,i);assert.equal(r.total,total);assert.equal(r.reviewCount,review);assert.ok(r.csv.includes(token),r.csv);
 nodes.txt3plOrders.value=o;nodes.txt3plInvoice.value=i;api.run3plAudit();
 assert.equal(nodes.out3plReport.value,r.csv);assert.ok(nodes.lbl3plSummary.textContent.includes('$'+(total/100).toFixed(2)));
 assert.equal(nodes.btnDl3pl.disabled,false);
});
test('sample uses actual application handler and corrected total',()=>{
 api.loadSample3pl();api.run3plAudit();assert.match(nodes.lbl3plSummary.textContent,/\$5\.70 .*1 of 6/);
 assert.match(nodes.out3plReport.value,/DOCUMENTED_VARIANCE/);assert.match(nodes.out3plReport.value,/NEEDS_REVIEW/);
});
test('invalid CSV refuses export and clears stale output',()=>{
 nodes.txt3plInvoice.value=I+'A,10,"bad,0';api.run3plAudit();
 assert.match(nodes.lbl3plSummary.textContent,/Audit stopped/);
 assert.equal(nodes.out3plReport.value,'');assert.equal(nodes.btnDl3pl.disabled,true);
});
test('missing and duplicate headers fail closed',()=>{
 assert.throws(()=>api.audit3pl('order_id,actual_oz\nA,10',I+'A,10,2.50,0'),/Missing required column/);
 assert.throws(()=>api.audit3pl('order_id,actual_oz,expected_pick_fee,expected_pick_fee\nA,10,2.50,2.50',I+'A,10,2.50,0'),/duplicate CSV header/);
});
