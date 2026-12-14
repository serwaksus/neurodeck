'use strict';
const {test, expect} = require('@playwright/test');
const seedSave = require('./seed.cjs');
test.use({serviceWorkers:'block'});

async function enter(page) {
    await page.goto('/');
    await page.waitForFunction(()=>window.NDC3 && window.NDC3.getState());
    await page.evaluate(()=>{
        document.querySelectorAll('.modal-overlay.show, #toast.show').forEach(el=>el.classList.remove('show'));
        switchView('inv');
    });
    await expect(page.locator('#armModel')).toHaveAttribute('data-ready','true');
}

for (const viewport of [{width:320,height:680},{width:390,height:844},{width:1366,height:900}]) {
    test('Armory • '+viewport.width+' • model, preview, compare, save, swap and reload',async ({page})=>{
        await page.setViewportSize(viewport);
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.route('**/telegram-web-app.js',r=>r.abort());
        const errors=[];
        page.on('pageerror',err=>errors.push(err.message));
        const seed=seedSave();
        seed.forged=[1,2].map(id=>({id,name:'Карта '+id,meta:'утро',streak:25,stat:'str',rank:'SSS',mastery:5,masteryThreshold:5,totalCompletions:25}));
        seed.inventory={equipped:{chest:{id:'chestVirtue',uid:'i1'},weapon:{id:'swordDiscipline',uid:'i2'}},
            backpack:[{id:'chestWyrm',uid:'i3'},{id:'swordGlacier',uid:'i4'}]};
        await page.addInitScript(seed=>{
            if(localStorage.getItem('arm-test')) return;
            ['onboarding_done','starter_done','hint_view_inv','hint_view_deck'].forEach(k=>localStorage.setItem('neurodeck_'+k,'1'));
            localStorage.setItem('neurodeck_full_save',JSON.stringify(seed));
            localStorage.setItem('arm-test','1');
        },seed);
        await enter(page);
        const model=page.locator('#armModel'), portrait=page.locator('#heroAvatar .arm-portrait');
        const bitmap=()=>model.evaluate(c=>c.toDataURL());
        const button=act=>page.locator('#armStage [data-action="'+act+'"]');
        const initial=await bitmap();
        await expect(portrait).toHaveAttribute('data-look',/chestVirtue/);
        expect(await page.locator('#view-inv').evaluate(v=>v.scrollWidth<=v.clientWidth+1)).toBe(true);
        expect(await page.locator('.paperdoll .slot').count()).toBe(9);
        await page.locator('[data-action="arm-save"][data-index="0"]').click();
        await page.locator('#backpackGrid .has-item').first().click();
        await expect(model).toHaveAttribute('data-look',/chestWyrm/);
        await expect(portrait).toHaveAttribute('data-look',/chestVirtue/);
        expect(await bitmap()).not.toBe(initial);
        await expect(page.locator('#armSelection')).toContainText('Сила +4');
        await button('arm-compare').click();
        expect(await bitmap()).toBe(initial);
        await button('arm-compare').click();
        await button('equip-item').click();
        await expect(portrait).toHaveAttribute('data-look',/chestWyrm/);
        await button('arm-zoom').click();
        await expect(model).toHaveAttribute('data-look',/^chest:/);
        await button('arm-zoom').click();
        await enter(page);
        await expect(model).toHaveAttribute('data-look',/chestWyrm/);
        await page.locator('[data-action="arm-wear"][data-index="0"]').click();
        await expect(model).toHaveAttribute('data-look',/chestVirtue/);
        await page.locator('.slot[data-slot="weapon"]').click();
        await button('unequip-item').click();
        await expect(model).not.toHaveAttribute('data-look',/swordDiscipline/);
        expect(errors).toEqual([]);
    });
}
