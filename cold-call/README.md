# Where Cold Call's facts come from

Cold Call teaches, so what it says should be checkable. A working refrigeration technician or teacher
has not reviewed it yet; until one does, treat it as a learning game and not as course material.

## The faults and their patterns

| Fault | What changes | Source |
| --- | --- | --- |
| Refrigerant leak | Low pressures, high superheat, low subcooling, a cool condenser, bubbles if it is bad enough | [ACHR News: seven signs of low refrigerant](https://www.achrnews.com/articles/137329-seven-signs-of-low-refrigerant-in-a-system) |
| Blocked filter drier | Low pressures and high superheat like a leak, but normal to high subcooling; most of the refrigerant held in the receiver, and frost or a cold spot after the blockage | [ACHR News: restricted filter driers](https://www.achrnews.com/articles/145687-how-to-diagnose-partially-restricted-filter-driers), [ACHR News: checklists for finding the cause](https://www.achrnews.com/articles/152788-checklists-can-help-determine-what-is-causing-the-problem-in-a-refrigeration-system) |
| Dirty condenser | High head pressure and condenser split, normal superheat, normal to high subcooling | [ACHR News: the troubleshooting checklist](https://achrnews.com/articles/147224-creating-the-ultimate-refrigeration-troubleshooting-checklist) |
| Stopped evaporator fan | Low superheat, low pressures, normal subcooling; ice in front of the stopped fan | [ACHR News: a frosted coil is not an overcharge](https://www.achrnews.com/articles/142963-dont-confuse-a-frosted-evaporator-coil-with-refrigerant-overcharge), [Renergy: ice patterns](https://www.renergytech.com/articles/temperaturewise/walk-in-evaporator-coil/) |
| Worn door seal | More heat and damp coming in, with a loop that reads nearly healthy | [Danfoss: cold room fault diagnosis](https://www.danfoss.com/en/industries/food-and-beverage/dcs/cold-rooms/system-design-component-selection/application-vertical-market-sizing/troubleshooting-fault-diagnosis/) |

- **Frost:** a light, even frost on a cooler's coil that clears between runs is normal, and frost only where the refrigerant enters means a starved coil ([Renergy](https://www.renergytech.com/articles/temperaturewise/walk-in-evaporator-coil/)). Bubbles in the sight glass can mean a leak or a blockage before it ([Danfoss](https://www.danfoss.com/en/industries/food-and-beverage/dcs/cold-rooms/system-design-component-selection/application-vertical-market-sizing/troubleshooting-fault-diagnosis/)).
- **Pressures:** worked out from an R-134a chart, checked in the tests against readings printed in the articles above and [Parker Sporlan's card](https://www.parker.com/content/dam/Parker-com/Literature/Sporlan/Sporlan-pdf-files/Sporlan-pdf-Educational/Form-1-PT-Card.pdf).
- **Healthy cooler:** a coil about ten degrees colder than the box ([HVAC School](https://hvacrschool.com/td-refrigeration-evaporators/)).
- **The law:** who must be certified ([EPA](https://www.epa.gov/section608/section-608-technician-certification-requirements)), the ban on venting, and leak testing with nitrogen ([EPA test topics](https://www.epa.gov/section608/test-topics)).

## What was worked out, not looked up

The exact temperatures in `plant.js` are examples chosen for this cooler to follow the patterns above.
Also from general trade knowledge rather than a source listed here: the oily stain at a leak, the
receiver being near empty with a leak, warm air entering at the top of a door, the paper test on a door
seal, and fitting a new drier whenever a system is opened. A reviewer should look at these first.
